import { useEffect } from "react";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import {
  isHardProtected,
  isSoftProtected,
  translateApprovedInterfaceText,
  translateTextNode,
  type TranslationMemory,
} from "./ApplicationInterfaceTranslatorHelpers";
export { translateApprovedInterfaceText } from "./ApplicationInterfaceTranslatorHelpers";

const TRANSLATABLE_ATTRIBUTES = ["aria-label", "title", "placeholder"] as const;
// Radix Dialog mounts its content directly under body in current releases.
const PORTAL_SELECTOR = '[data-radix-portal], [data-i18n-portal], [role="dialog"], [role="alertdialog"]';
const TRANSLATION_OBSERVER_OPTIONS: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: [...TRANSLATABLE_ATTRIBUTES],
};

type TranslatableAttribute = (typeof TRANSLATABLE_ATTRIBUTES)[number];

const attributeTranslationMemory = new WeakMap<Element, Map<TranslatableAttribute, TranslationMemory>>();

function getAttributeMemory(
  element: Element,
  attribute: TranslatableAttribute,
  currentValue: string
): TranslationMemory {
  let attributes = attributeTranslationMemory.get(element);
  if (!attributes) {
    attributes = new Map();
    attributeTranslationMemory.set(element, attributes);
  }

  const existing = attributes.get(attribute);
  if (existing && currentValue === existing.applied) return existing;

  const next = { source: currentValue, applied: currentValue };
  attributes.set(attribute, next);
  return next;
}

function translateAttributes(element: Element, language: ApplicationLanguage) {
  if (isHardProtected(element) || isSoftProtected(element)) return;

  for (const attribute of TRANSLATABLE_ATTRIBUTES) {
    const currentValue = element.getAttribute(attribute);
    if (!currentValue) continue;

    const memory = getAttributeMemory(element, attribute, currentValue);
    const translated = translateApprovedInterfaceText(memory.source, language);
    const nextValue = (translated ?? memory.source).trim();

    memory.applied = nextValue;
    if (nextValue !== currentValue) element.setAttribute(attribute, nextValue);
  }
}

export function translateInterfaceTree(root: Node, language: ApplicationLanguage) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root as Text, language);
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root as Element, language);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let current: Node | null = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) translateTextNode(current as Text, language);
    else translateAttributes(current as Element, language);
    current = walker.nextNode();
  }
}

function eachPortal(node: Node, visit: (portal: Element) => void) {
  if (!(node instanceof Element)) return;
  if (node.matches(PORTAL_SELECTOR)) visit(node);
  node.querySelectorAll(PORTAL_SELECTOR).forEach(visit);
}

function observePortals(root: Element, onContentChange: MutationCallback, onPortal: (portal: Element) => void) {
  const active = new Map<Element, MutationObserver>();
  function open(portal: Element) {
    if (root.contains(portal) || active.has(portal)) return;
    const observer = new MutationObserver(onContentChange);
    active.set(portal, observer);
    observer.observe(portal, TRANSLATION_OBSERVER_OPTIONS);
    onPortal(portal);
  }
  function close(portal: Element) {
    active.get(portal)?.disconnect();
    active.delete(portal);
  }
  document.querySelectorAll(PORTAL_SELECTOR).forEach(open);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) eachPortal(node, close);
      for (const node of record.addedNodes) eachPortal(node, open);
    }
  });
  // Observe descendants only inside the app root and individual mounted portals.
  observer.observe(document.body, { childList: true });
  return () => {
    observer.disconnect();
    for (const portal of active.keys()) close(portal);
  };
}

export function ApplicationInterfaceTranslator({ language }: { language: ApplicationLanguage }) {
  useEffect(() => {
    if (language === "en") return;

    const root = document.getElementById("root");
    if (!root) return;

    const pending = new Set<Node>();
    let frame: number | null = null;

    const flush = () => {
      frame = null;
      for (const node of pending) translateInterfaceTree(node, language);
      pending.clear();
    };

    const schedule = (node: Node) => {
      for (const existing of pending) {
        if (existing === node || existing.contains(node)) return;
        if (node.contains(existing)) pending.delete(existing);
      }
      pending.add(node);
      if (frame === null) frame = window.requestAnimationFrame(flush);
    };

    translateInterfaceTree(root, language);
    const onContentChange: MutationCallback = (records) => {
      for (const record of records) {
        for (const node of record.addedNodes) schedule(node);
        if (record.type === "characterData" || record.type === "attributes") schedule(record.target);
      }
    };
    const rootObserver = new MutationObserver(onContentChange);
    rootObserver.observe(root, TRANSLATION_OBSERVER_OPTIONS);
    const stopObservingPortals = observePortals(root, onContentChange, schedule);

    return () => {
      rootObserver.disconnect();
      stopObservingPortals();
      pending.clear();
      if (frame !== null) window.cancelAnimationFrame(frame);

      // The non-English translator is not mounted in English mode. Restore its
      // imperative DOM edits once while this already-loaded runtime is leaving,
      // then English runs with no translation observers or tree scanning.
      translateInterfaceTree(root, "en");
      document.querySelectorAll(PORTAL_SELECTOR).forEach((portal) => translateInterfaceTree(portal, "en"));
    };
  }, [language]);

  return null;
}
