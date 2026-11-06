type AccentRuleProps = {
  className?: string;
};

/**
 * The design system's single gold mark: a short rule under a page's main heading.
 * Decorative only — use at most one per view.
 */
export default function AccentRule({ className = '' }: AccentRuleProps) {
  return <span aria-hidden="true" className={`block h-1 w-12 rounded-full bg-accent ${className}`} />;
}
