# Running CI on a self-hosted runner

All Linux jobs in `.github/workflows/` run on a machine you own instead of GitHub's paid
machines. You set it up **once**. After that, every pull request gets its checks
automatically, with the same names as before, so branch protection keeps working.

Every Linux job uses this line:

```yaml
runs-on: ${{ vars.LINUX_RUNNER || 'self-hosted' }}
```

- With no repository variable set, jobs go to your self-hosted runner.
- To send them back to GitHub's machines, add a repository variable `LINUX_RUNNER` with the
  value `ubuntu-26.04` (repo **Settings → Secrets and variables → Actions → Variables**).
  Delete the variable to switch back to your runner.

`native-builds.yml` is not changed. Its Android, desktop and Windows builds still run on GitHub's
machines, but only weekly, on `desktop-v*` tags and when started by hand.

## 1. Get a machine

Any always-on Linux machine works. Two free or cheap choices:

**Oracle Cloud Always Free (recommended, free).** Create an account at cloud.oracle.com, then
create **two** instances (Compute → Instances → Create):

| Setting | Value |
|---|---|
| Image | Ubuntu 24.04 |
| Shape | Ampere A1 (ARM), **2 OCPU, 12 GB memory** |
| Boot volume | 100 GB |

The free allowance is 4 OCPU, 24 GB of memory and 200 GB of disk in total, so two of these use it
all. Use two machines, not one big one: the database jobs bind PostgreSQL to port 5432, so two
jobs can't run on the same machine at the same time. Two machines run two jobs in parallel.

**A spare PC or laptop** running Ubuntu 24.04, at least 4 cores, 8 GB of memory and 100 GB of
free disk. It has to stay on and connected.

## 2. Prepare each machine

SSH into the machine (`ssh ubuntu@<public-ip>` on Oracle) and run:

```bash
# Tools the workflows use
sudo apt-get update
sudo apt-get install -y git curl jq unzip zip python3 python3-pip build-essential ca-certificates

# Docker: the database jobs start PostgreSQL in containers
curl -fsSL https://get.docker.com | sudo sh

# GitHub CLI: several workflows call `gh api`
sudo apt-get install -y gh || {
  curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    | sudo tee /etc/apt/sources.list.d/github-cli.list
  sudo apt-get update && sudo apt-get install -y gh
}

# A dedicated user for the runner. It may use Docker and sudo without a password,
# because some workflow steps install packages with sudo.
sudo useradd -m -s /bin/bash runner
sudo usermod -aG docker runner
echo 'runner ALL=(ALL) NOPASSWD:ALL' | sudo tee /etc/sudoers.d/runner

# Weekly clean-up so old Docker images and build files don't fill the disk
echo '0 4 * * 0 root docker system prune -af --filter until=168h >/dev/null 2>&1' \
  | sudo tee /etc/cron.d/docker-prune
```

Do **not** install a PostgreSQL server on the machine. It would take port 5432, which the jobs need.

## 3. Install the runner

1. On GitHub, open the repo → **Settings → Actions → Runners → New self-hosted runner**.
2. Choose **Linux** and the machine's architecture: **ARM64** for Oracle Ampere, **x64** for a normal PC.
3. Become the runner user and make a folder:

   ```bash
   sudo -iu runner
   mkdir actions-runner && cd actions-runner
   ```

4. Copy and run the **Download** commands shown on the GitHub page.
5. Run the **Configure** command from the page, adding `--unattended`. It looks like:

   ```bash
   ./config.sh --url https://github.com/Hassan-Merhi/ERP-FACTORY-SYSTEM --token <TOKEN-FROM-PAGE> --unattended
   ```

   Accept the default labels (`self-hosted`, `Linux`, `ARM64`/`X64`). Give each machine its own name.
   The token expires after an hour, so take a new one from the page for the second machine.
6. Install it as a service so it starts on boot:

   ```bash
   exit                                   # back to your normal user
   cd /home/runner/actions-runner
   sudo ./svc.sh install runner
   sudo ./svc.sh start
   ```

7. Back on the **Runners** page, the machine shows as **Idle** (green). Repeat on the second machine.

## 4. Stop GitHub charging you

Under your account **Settings → Billing and plans → Budgets and alerts**, set the Actions budget to
**$0** and turn on "stop usage when budget is reached". Your self-hosted jobs keep running, and
nothing can run up a bill on GitHub's machines.

## 5. Check it works

Open a pull request, or push to one. Its checks show as queued, then run on your machine. The
Runners page shows the runner as **Active** while a job runs.

## Things to know

- **The repo must stay private.** On a public repo, anyone could open a pull request and run their
  code on your machine.
- **If the runner is off, jobs wait** ("Waiting for a runner to pick up this job…") and start once
  it's back. They give up after 24 hours.
- **It's slower than GitHub at first.** A full PR run has many jobs, and each machine runs one job
  at a time. Add machines to go faster.
- **Updates:** the runner updates itself. Run `sudo apt-get update && sudo apt-get upgrade -y`
  on the machine now and then.
- **Logs if something breaks:** `sudo journalctl -u 'actions.runner.*' -f` on the machine.
- **ARM machines:** everything in the PR checks runs on ARM64. If a tool ever ships only for x64,
  set `LINUX_RUNNER` back to `ubuntu-26.04` for that run, or add an x64 machine.
