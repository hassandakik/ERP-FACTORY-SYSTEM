// The /rules/branches/main endpoint already returns the active rules applying
// to main. Validate that read-only snapshot against the repository policy.
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isContext = (value) => typeof value === "string" && value.trim().length > 0;

/** Returns actionable errors; an empty array means live status protection matches policy. */
export function validateLiveProtection(rules, policy) {
  const errors = [];
  if (!isObject(policy)) return ["Protection policy must be an object."];
  if (policy.strictRequiredStatusChecks !== true) {
    errors.push("Protection policy must require strict status checks.");
  }

  const lists = {};
  for (const field of ["requiredContexts", "postMergeOnlyContexts", "retiredCompatibilityContexts"]) {
    const value = policy[field];
    if (!Array.isArray(value) || value.some((context) => !isContext(context))) {
      errors.push(`Protection policy ${field} must be an array of nonempty context names.`);
      lists[field] = [];
      continue;
    }
    lists[field] = value;
    if (field === "requiredContexts" && value.length === 0) {
      errors.push("Protection policy requiredContexts must not be empty.");
    }
    if (new Set(value).size !== value.length) errors.push(`Protection policy ${field} contains duplicate contexts.`);
  }
  const required = new Set(lists.requiredContexts);
  const forbidden = new Set([...lists.postMergeOnlyContexts, ...lists.retiredCompatibilityContexts]);
  for (const context of required) {
    if (forbidden.has(context)) errors.push(`Protection policy both requires and forbids context: ${context}`);
  }

  if (!Array.isArray(rules)) return [...errors, "Live active rules must be an array."];
  const statusRules = [];
  for (const [index, rule] of rules.entries()) {
    if (!isObject(rule) || typeof rule.type !== "string" || !rule.type.trim()) {
      errors.push(`Live active rule ${index + 1} must be an object with a rule type.`);
    } else if (rule.type === "required_status_checks") {
      statusRules.push(rule);
    }
  }
  if (statusRules.length === 0) errors.push("Live main rules are missing required_status_checks protection.");

  const configured = new Set();
  for (const [index, rule] of statusRules.entries()) {
    const label = `Live required_status_checks rule ${index + 1}`;
    const parameters = rule.parameters;
    if (!isObject(parameters)) {
      errors.push(`${label} must provide parameters.`);
      continue;
    }
    if (parameters.strict_required_status_checks_policy !== true) {
      errors.push(`${label} must enable strict_required_status_checks_policy=true.`);
    }
    if (!Array.isArray(parameters.required_status_checks)) {
      errors.push(`${label} parameters.required_status_checks must be an array.`);
      continue;
    }
    for (const check of parameters.required_status_checks) {
      if (!isObject(check) || !isContext(check.context)) {
        errors.push(`${label} contains a malformed required context.`);
      } else {
        configured.add(check.context);
      }
    }
  }

  for (const context of required) {
    if (!configured.has(context)) errors.push(`Live main rules are missing required context: ${context}`);
  }
  for (const context of configured) {
    if (forbidden.has(context))
      errors.push(`Live main rules require a forbidden post-merge or retired context: ${context}`);
  }
  return errors;
}
