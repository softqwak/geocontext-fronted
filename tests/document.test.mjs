import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMarkdownDocument, renderDocumentHtml } from '../src/shared/document-text.ts';

test('Documents render safely as plain text or Markdown', () => {
    assert.equal(isMarkdownDocument('text/markdown', 'a.txt'), true);
    assert.equal(isMarkdownDocument('text/plain', 'a.md'), true);
    assert.equal(isMarkdownDocument('text/plain', 'a.txt'), false);

    const plain = renderDocumentHtml('Первая строка\nВторая <script>alert(1)</script>', false);
    assert.match(plain, /Первая строка<br>/);
    assert.equal(plain.includes('<script>'), false);
    assert.match(plain, /&lt;script&gt;/);

    const md = renderDocumentHtml('# Заголовок\n\n- пункт\n\n[Ссылка](https://example.org)', true);
    assert.match(md, /<h1>Заголовок<\/h1>/);
    assert.match(md, /<li>пункт<\/li>/);
    assert.match(md, /target="_blank"/);
    assert.match(md, /rel="noopener noreferrer"/);
    assert.equal(/href="javascript:/i.test(renderDocumentHtml('[x](javascript:alert(1))', true)), false);
});
