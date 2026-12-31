import { ApprovalAlertRepository } from '../../repositories/ApprovalAlertRepository';
import { defaults, parseRules, Rule } from '../approvalRules';
import { render, TemplateId } from './catalog';

export async function readRules(repository: Pick<ApprovalAlertRepository, 'read'> = new ApprovalAlertRepository()) {
  const saved = await repository.read();
  if (!saved) return { group: true, rules: defaults };
  // Older installations do not have rows for events introduced later.
  const stored = JSON.parse(saved);
  return parseRules({ group: stored.group, rules: defaults.map(base =>
    stored.rules.find((item: Rule) => item.id === base.id) ?? base) });
}

export function formatted(rules: Rule[], id: TemplateId, values: Record<string, string> = {}) {
  const rule = rules.find(item => item.id === id)!;
  const singleLine = (text: string) => render(text, values).replace(/[\r\n]+/g, ' ');
  return { ...rule, title: singleLine(rule.title), subject: singleLine(rule.subject),
    message: render(rule.message, values), body: render(rule.body, values), text: render(rule.text, values) };
}
