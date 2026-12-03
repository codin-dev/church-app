import { describe, expect, it } from 'vitest';
import { parseChangelog } from '../changelog';

const fixture = `# Changelog

## [Unreleased]

- not yet shipped

## [1.4.1] - 2026-11-20

- Fixed a thing

- Fixed another thing

## [1.5.0] - 2026-12-02

- Added a feature
`;

describe('parseChangelog', () => {
  it('returns released sections newest first with bullet text only', () => {
    expect(parseChangelog(fixture)).toEqual([
      { version: '1.5.0', notes: '- Added a feature' },
      { version: '1.4.1', notes: '- Fixed a thing\n- Fixed another thing' },
    ]);
  });

  it('returns an empty list when there are no released sections', () => {
    expect(parseChangelog('# Changelog\n\n## [Unreleased]\n\n- x\n')).toEqual([]);
  });

  it('handles CRLF line endings', () => {
    expect(parseChangelog('## [1.0.0] - d\r\n\r\n- a\r\n')).toEqual([{ version: '1.0.0', notes: '- a' }]);
  });
});
