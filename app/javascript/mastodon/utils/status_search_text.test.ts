import { getStatusSearchText, statusSearchHtml } from './status_search_text';

describe('status search text', () => {
  it('decodes entities and preserves paragraph and line breaks', () => {
    const html = statusSearchHtml(
      { content: '<p>Friends &amp; neighbours</p><p>Second<br>line</p>', media_attachments: [] },
      'Content warning',
    );
    expect(getStatusSearchText({ search_index_html: html })).toBe(
      'Content warning\n\nFriends & neighbours\n\nSecond\nline',
    );
  });

  it('uses the existing plain text for already-normalized statuses', () => {
    expect(getStatusSearchText({ search_index: 'Existing plaintext' })).toBe('Existing plaintext');
  });

  it('does not reparse identical markup for another consumer', () => {
    const parse = vi.spyOn(DOMParser.prototype, 'parseFromString');
    try {
      const status = { search_index_html: '<p>Shared label fixture</p>' };
      expect(getStatusSearchText(status)).toBe('Shared label fixture');
      expect(getStatusSearchText(status)).toBe('Shared label fixture');
      expect(parse).toHaveBeenCalledTimes(1);
    } finally {
      parse.mockRestore();
    }
  });
});
