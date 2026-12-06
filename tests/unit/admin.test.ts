import { describe, expect, it } from 'vitest';
import { blocksToHtml, blocksToMarkdown, markdownToBlocks, moveBlock, inline, safeUrl, slugify, type Block } from '../../src/admin/blocks';
import { GitHubClient, GitHubError, parseRepo, utf8ToBase64 } from '../../src/admin/github';
import { variantWidths } from '../../src/admin/images';
import { sanitizeHtml } from '../../src/services/sanitize';

describe('admin blocks', () => {
  it('escapes text and only links safe URLs', () => {
    expect(inline('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
    expect(inline('**太字** [公式](https://example.com/a?b=1&c=2)')).toBe('<strong>太字</strong> <a href="https://example.com/a?b=1&amp;c=2">公式</a>');
    expect(inline('[x](javascript:alert(1))')).not.toContain('<a');
    expect(safeUrl('//evil.example')).toBe(false);
    expect(safeUrl('http://insecure.example')).toBe(false);
    expect(safeUrl('/news/a/b.webp')).toBe(true);
  });

  it('serialises blocks to HTML that survives the site sanitizer unchanged in meaning', () => {
    const blocks: Block[] = [
      { id: '1', type: 'h2', text: '見出し' },
      { id: '2', type: 'p', text: '一行目\n二行目' },
      { id: '3', type: 'ul', items: ['a', '', 'b'] },
      { id: '4', type: 'image', src: '/news/x/hero-960.webp', alt: 'ゲーム画面', caption: '説明', width: 960, height: 540 },
      { id: '5', type: 'image', src: 'javascript:alert(1)', alt: '', caption: '', width: 0, height: 0 },
      { id: '6', type: 'quote', text: '' },
    ];
    const html = blocksToHtml(blocks);
    expect(html).toContain('<h2>見出し</h2>');
    expect(html).toContain('<p>一行目<br>二行目</p>');
    expect(html).toContain('<ul><li>a</li><li>b</li></ul>');
    expect(html).toContain('<img src="/news/x/hero-960.webp" alt="ゲーム画面" width="960" height="540">');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('blockquote');
    const clean = sanitizeHtml(html);
    expect(clean).toContain('見出し');
    expect(clean).toContain('/news/x/hero-960.webp');
  });

  it('round-trips wiki Markdown', () => {
    const md = '## 概要\n\n本文です。\n\n- 一\n- 二\n\n### 詳細';
    const blocks = markdownToBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['h2', 'p', 'ul', 'h3']);
    expect(blocksToMarkdown(blocks)).toBe(md);
  });

  it('moves blocks and makes slugs', () => {
    expect(moveBlock([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveBlock([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(slugify('ALMAZ Update #2!')).toBe('almaz-update-2');
    expect(slugify('日本語だけ')).toMatch(/^[a-z0-9]+$/);
  });

  it('never upscales image variants', () => {
    expect(variantWidths(3840)).toEqual([480, 960, 1920]);
    expect(variantWidths(1000)).toEqual([480, 960]);
    expect(variantWidths(300)).toEqual([300]);
  });
});

describe('admin GitHub client', () => {
  it('parses owner/repo', () => {
    expect(parseRepo('team-rasco/site')).toEqual({ owner: 'team-rasco', repo: 'site', base: 'main' });
    expect(parseRepo('https://github.com/team-rasco/site', 'dev')).toEqual({ owner: 'team-rasco', repo: 'site', base: 'dev' });
    expect(parseRepo('not a repo')).toBeNull();
    expect(parseRepo(undefined)).toBeNull();
  });

  it('creates one commit on a new branch and opens a pull request (never touches the base branch)', async () => {
    const calls: Array<{ method: string; url: string; body: any; auth: string }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : null;
      calls.push({ method: String(init.method), url, body, auth: String((init.headers as Record<string, string>).Authorization) });
      const u = url.replace('https://api.github.com/repos/o/r', '');
      const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
      if (u === '/git/ref/heads/main') return json({ object: { sha: 'BASE' } });
      if (u === '/git/commits/BASE') return json({ tree: { sha: 'TREE0' } });
      if (u === '/git/blobs') return json({ sha: `BLOB${calls.length}` }, 201);
      if (u === '/git/trees') return json({ sha: 'TREE1' }, 201);
      if (u === '/git/commits') return json({ sha: 'C1' }, 201);
      if (u === '/git/refs') return json({}, 201);
      if (u === '/pulls') return json({ html_url: 'https://github.com/o/r/pull/7', number: 7 }, 201);
      return json({ message: 'unexpected' }, 404);
    }) as unknown as typeof fetch;
    const gh = new GitHubClient('TOKEN', { owner: 'o', repo: 'r', base: 'main' }, fake);
    const res = await gh.saveAsPullRequest([
      { path: 'src/content/news.json', base64: utf8ToBase64('[]') },
      { path: 'public/news/old/a.webp', base64: null },
    ], 'ニュースを更新', 'body', 'admin');
    expect(res.prNumber).toBe(7);
    expect(res.branch).toMatch(/^admin\/\d{8}-\d{6}$/);
    expect(calls.every((c) => c.auth === 'Bearer TOKEN')).toBe(true);
    expect(calls.filter((c) => c.url.endsWith('/git/blobs'))).toHaveLength(1); // deletion needs no blob
    const tree = calls.find((c) => c.url.endsWith('/git/trees'))!.body;
    expect(tree.base_tree).toBe('TREE0');
    expect(tree.tree).toContainEqual({ path: 'public/news/old/a.webp', mode: '100644', type: 'blob', sha: null });
    expect(calls.find((c) => c.url.endsWith('/git/commits') && c.method === 'POST')!.body.parents).toEqual(['BASE']);
    expect(calls.find((c) => c.url.endsWith('/git/refs'))!.body.ref).toBe(`refs/heads/${res.branch}`);
    expect(calls.find((c) => c.url.endsWith('/pulls'))!.body).toMatchObject({ base: 'main', head: res.branch });
    // nothing ever PATCHes/updates an existing ref (the base branch is never written)
    expect(calls.some((c) => c.method === 'PATCH' || c.method === 'PUT' || c.method === 'DELETE')).toBe(false);
  });

  it('surfaces API errors', async () => {
    const fake = (async () => new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 })) as unknown as typeof fetch;
    const gh = new GitHubClient('x', { owner: 'o', repo: 'r', base: 'main' }, fake);
    await expect(gh.saveAsPullRequest([{ path: 'a', base64: '' }], 't', 'b')).rejects.toBeInstanceOf(GitHubError);
  });
});
