import type { Page } from '@playwright/test';

type Weight = [number, number, number];
type Rule = { value: string; file: string; selector: string };

/**
 * Places where two stylesheets give one element different values for the same property with the
 * same priority, so only the order the files load in decides. The built site loads them in another
 * order than the dev server, and in yet another order after other pages were visited, so each such
 * place can look right here and wrong for users. Runs on the dev server, where every stylesheet
 * keeps its file name; hover and focus styles are only seen while they apply.
 */
export const cssOrderClashes = (page: Page) =>
  page.evaluate(() => {
    // Part of the first stylesheet of every page, on the dev server and on the built site alike.
    const alwaysFirst = /^(global|tokens|native|donation-unread|auth)\.css$/;
    const splitList = (text: string) => {
      const parts = [''];
      let depth = 0;
      for (const char of text) {
        if ('(['.includes(char)) depth += 1;
        if (')]'.includes(char)) depth -= 1;
        if (char === ',' && !depth) parts.push('');
        else parts[parts.length - 1] += char;
      }
      return parts.map((part) => part.trim()).filter(Boolean);
    };
    const compare = (a: Weight, b: Weight) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    /** CSS specificity: ids, then classes, attributes and pseudo-classes, then tags. */
    const weigh = (selector: string): Weight => {
      const total: Weight = [0, 0, 0];
      let rest = selector;
      for (;;) {
        const call = /:([\w-]+)\(/.exec(rest);
        if (!call) break;
        let end = call.index + call[0].length;
        for (let depth = 1; depth && end < rest.length; end += 1)
          depth += rest[end] === '(' ? 1 : rest[end] === ')' ? -1 : 0;
        if (['is', 'not', 'has'].includes(call[1]!)) {
          const inside = splitList(rest.slice(call.index + call[0].length, end - 1)).map(weigh);
          inside
            .sort(compare)
            .at(-1)
            ?.forEach((value, index) => (total[index]! += value));
        } else if (call[1] !== 'where') total[1] += 1;
        rest = `${rest.slice(0, call.index)} ${rest.slice(end)}`;
      }
      const count = (pattern: RegExp, place: 0 | 1 | 2) => {
        total[place] += rest.match(pattern)?.length ?? 0;
        rest = rest.replace(pattern, ' ');
      };
      count(/::[\w-]+/g, 2);
      count(/\[[^\]]*\]/g, 1);
      count(/#[\w-]+/g, 0);
      count(/\.[\w-]+/g, 1);
      count(/:[\w-]+/g, 1);
      count(/[a-z][\w-]*/gi, 2);
      return total;
    };
    /** Whether the nearest container of that name meets a (min|max-width: Npx) query. */
    const inContainer = (element: Element, rule: CSSContainerRule) => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.containerType === 'normal') continue;
        if (rule.containerName && !style.containerName.split(' ').includes(rule.containerName))
          continue;
        const width =
          node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const sizes = rule.containerQuery.matchAll(/\((min|max)-width:\s*([\d.]+)px\)/g);
        return [...sizes].every(([, side, size]) =>
          side === 'min' ? width >= Number(size) : width <= Number(size),
        );
      }
      return false;
    };
    const winners = new Map<Element, Map<string, { priority: string; rules: Rule[] }>>();
    const read = (rule: CSSStyleRule, file: string, container?: CSSContainerRule) => {
      for (const selector of splitList(rule.selectorText)) {
        const pseudo = /::?(before|after)$/.exec(selector)?.[0] ?? '';
        if (!pseudo && selector.includes('::')) continue;
        const elements = [
          ...document.querySelectorAll(selector.slice(0, selector.length - pseudo.length) || '*'),
        ].filter((element) => {
          const box = element.getBoundingClientRect();
          return (box.width || box.height) && (!container || inContainer(element, container));
        });
        if (!elements.length) continue;
        const weight = weigh(selector);
        for (const name of rule.style) {
          const value =
            rule.style.getPropertyValue(name) ||
            // A shorthand that holds a variable leaves its longhands empty: compare its own text.
            rule.style.cssText
              .split(';')
              .map((text) => text.trim())
              .filter((text) => name.startsWith(text.split(':')[0]!.split('-')[0]!))
              .join('; ');
          const priority = [rule.style.getPropertyPriority(name) ? 1 : 0, ...weight]
            .map((part) => String(part).padStart(3, '0'))
            .join('.');
          for (const element of elements) {
            const properties = winners.get(element) ?? new Map();
            winners.set(element, properties);
            const best = properties.get(pseudo + name);
            if (!best || priority > best.priority)
              properties.set(pseudo + name, { priority, rules: [{ value, file, selector }] });
            else if (priority === best.priority) best.rules.push({ value, file, selector });
          }
        }
      }
    };
    const visit = (rules: CSSRuleList, file: string, container?: CSSContainerRule) => {
      for (const rule of rules)
        if (rule instanceof CSSStyleRule) read(rule, file, container);
        else if (rule instanceof CSSContainerRule) visit(rule.cssRules, file, rule);
        else if (rule instanceof CSSSupportsRule) visit(rule.cssRules, file, container);
        else if (rule instanceof CSSMediaRule && matchMedia(rule.conditionText).matches)
          visit(rule.cssRules, file, container);
    };
    for (const sheet of document.styleSheets) {
      const path = (sheet.ownerNode as HTMLElement | null)?.dataset.viteDevId;
      const file = path?.split(/[\\/]/).pop() ?? '';
      if (file && !alwaysFirst.test(file)) visit(sheet.cssRules, file);
    }
    const clashes = new Map<string, Set<string>>();
    for (const properties of winners.values())
      for (const [property, { rules }] of properties) {
        // Inside one file the last rule always wins, so only that one can meet another file's.
        const [first, ...others] = new Map(rules.map((rule) => [rule.file, rule])).values();
        for (const other of others) {
          if (other.value === first!.value) continue;
          const pair = [first!, other].map((rule) => `${rule.file}: ${rule.selector}`).sort();
          const key = pair.join('  <>  ');
          clashes.set(key, (clashes.get(key) ?? new Set()).add(property));
        }
      }
    return [...clashes].map(([pair, properties]) => `${pair}  (${[...properties].join(', ')})`);
  });
