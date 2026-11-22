// Extracted from ./trackTraceScraper.ts
import type { Target } from "puppeteer";
import { logger } from "./logger";
import { urlHostMatches } from "./urlHost";
import type { Page } from "puppeteer-core";
import type { scrapeTrackTraceStep1 } from "./scrapeTrackTraceStep1";
import { NAV_TIMEOUT_MS } from "./scrapeTrackTraceStep1";

export async function scrapeTrackTraceStep2(
  { activeBrowser }: Pick<Awaited<ReturnType<typeof scrapeTrackTraceStep1>>, "activeBrowser">,
  page: Page,
  containerNumber: string,
  newTabUrl: string | null
) {
  const newTabPromise = new Promise<string | null>((resolve) => {
    const handler = (target: Target) => {
      try {
        const url: string = target.url?.() ?? "";
        if (url && url.startsWith("http") && !urlHostMatches(url, "track-trace.com")) {
          activeBrowser.off("targetcreated", handler);
          resolve(url);
        }
      } catch {
        /* ignore */
      }
    };
    activeBrowser.on("targetcreated", handler);
    // Auto-resolve after 12 s if no new tab opens
    setTimeout(() => {
      activeBrowser.off("targetcreated", handler);
      resolve(null);
    }, 12_000);
  });

  // Inspect the page to find the "Track direct" link href and form action
  const pageInfo: { directHref: string | null; formAction: string | null; inputValue: string | null } = await page
    .evaluate((cn: string) => {
      const inputSels = [
        'input[name="query"]',
        'input[name="number"]',
        'input[name="container"]',
        'input[name="q"]',
        'input[name="trackingNumber"]',
        "#number",
        "#query",
        'input[type="text"]',
      ];
      let input: HTMLInputElement | null = null;
      for (const sel of inputSels) {
        const el = document.querySelector(sel) as HTMLInputElement | null;
        if (el) {
          input = el;
          break;
        }
      }

      // Ensure value is set
      if (input && !input.value) {
        input.value = cn;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }

      // Find "Track direct" link href
      const allEls = Array.from(document.querySelectorAll("a, button, input[type=submit]")) as HTMLElement[];
      const directEl = allEls.find((el) => {
        const t = (el.textContent ?? "").trim().toLowerCase();
        return t === "track direct" || t === "track" || t === "go";
      });
      const directHref = directEl instanceof HTMLAnchorElement ? directEl.href || null : null;

      const form = input?.closest("form");
      const formAction = form ? form.action || null : null;
      const inputValue = input?.value ?? null;

      return { directHref, formAction, inputValue };
    }, containerNumber)
    .catch(() => ({ directHref: null, formAction: null, inputValue: null }));

  logger.info(`[TrackTrace] pageInfo`, { pageInfo });

  // Navigate directly to the results URL if we have one; otherwise form-submit
  if (pageInfo.directHref && pageInfo.directHref !== page.url()) {
    logger.info(`[TrackTrace] Navigating directly to: ${pageInfo.directHref}`);
    try {
      await page.goto(pageInfo.directHref, { waitUntil: "networkidle2", timeout: NAV_TIMEOUT_MS });
    } catch {
      logger.info(`[TrackTrace] Direct nav networkidle2 timed out — continuing`);
    }
  } else {
    // Fall back: click/submit via evaluate()
    const submitResult: string = await page
      .evaluate((_cn: string): string => {
        const allLinks = Array.from(
          document.querySelectorAll("a, button, input[type=submit], input[type=button]")
        ) as HTMLElement[];
        const directBtn = allLinks.find((el) => {
          const t = (el.textContent ?? "").trim().toLowerCase();
          return t === "track direct" || t === "track" || t === "go" || t === "search";
        });
        if (directBtn) {
          directBtn.click();
          return `clicked:${directBtn.textContent?.trim()}`;
        }

        const form = (document.querySelector('input[type="text"]') as HTMLElement | null)?.closest("form");
        if (form) {
          (form as HTMLFormElement).submit();
          return "form_submitted";
        }
        return "no_submit_found";
      }, containerNumber)
      .catch(() => "evaluate_error");
    logger.info(`[TrackTrace] Submit fallback: ${submitResult}`);
  }

  // Wait for new tab OR try reading iframe contentDocument (same-origin about:blank)
  logger.info(`[TrackTrace] Waiting for new tab or iframe content (up to 12 s)…`);
  newTabUrl = await newTabPromise;
  logger.info(`[TrackTrace] New tab URL: ${newTabUrl ?? "none"}`);

  // Also try reading iframe contentDocument — works if track-trace writes
  // content into about:blank iframes via document.write() (same-origin)
  const iframeTexts: string[] = await page
    .evaluate(() =>
      Array.from(document.querySelectorAll("iframe")).map((f) => {
        try {
          return (f as HTMLIFrameElement).contentDocument?.body?.innerText?.slice(0, 2000) ?? "";
        } catch {
          return "cross-origin";
        }
      })
    )
    .catch(() => [] as string[]);
  const iframeContent = iframeTexts.filter((t) => t && t !== "cross-origin" && t.trim().length > 20).join("\n");
  if (iframeContent) logger.info(`[TrackTrace] Iframe content found: ${iframeContent.slice(0, 300)}`);

  if (newTabUrl) {
    // Navigate main page to the carrier URL that opened in the new tab
    logger.info(`[TrackTrace] Following new tab → ${newTabUrl}`);
    try {
      await page.goto(newTabUrl, { waitUntil: "networkidle2", timeout: NAV_TIMEOUT_MS });
    } catch {
      logger.info(`[TrackTrace] Carrier page nav timed out — continuing`);
    }
    await new Promise((r) => setTimeout(r, 6_000));
  } else if (!iframeContent) {
    await new Promise((r) => setTimeout(r, 2_000));
  }
  return { newTabUrl };
}
