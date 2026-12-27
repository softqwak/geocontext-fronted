import MarkdownItFactory, { type MarkdownIt, type RendererRule } from 'markdown-it';

function externalLinks(instance: MarkdownIt) {
    const renderToken: RendererRule = instance.renderer.rules.link_open
        ?? ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options));
    instance.renderer.rules.link_open = (tokens, index, options, env, self) => {
        const href = String(tokens[index].attrGet('href') ?? '');
        if (/^https?:\/\//i.test(href)) {
            tokens[index].attrSet('target', '_blank');
            tokens[index].attrSet('rel', 'noopener noreferrer');
        }
        return renderToken(tokens, index, options, env, self);
    };
    return instance;
}

const markdown = externalLinks(new MarkdownItFactory({ html: false, linkify: true, breaks: false }));
const plain = externalLinks(new MarkdownItFactory({ html: false, linkify: true, breaks: true }));

export function isMarkdownDocument(mediaType = '', name = '') {
    return /markdown/i.test(mediaType) || /\.(md|markdown)$/i.test(name);
}

export function renderDocumentHtml(text: string, markdownMode = false) {
    return (markdownMode ? markdown : plain).render(text);
}

export function truncateDocumentText(text: string, limit = 12000) {
    if (text.length <= limit) return text;
    const cut = text.slice(0, limit);
    const boundary = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '));
    return (boundary > limit * 0.8 ? cut.slice(0, boundary) : cut).trimEnd();
}
