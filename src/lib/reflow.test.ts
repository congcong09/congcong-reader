import { describe, expect, test } from "vitest";
import { normalizeHardWrappedParagraphs } from "./reflow";

describe("normalizeHardWrappedParagraphs", () => {
  test("merges pdftohtml-style per-line paragraphs into flowing paragraphs", () => {
    const html = `<body>
<p class="calibre1">失败，在乎的是成事的人，怕的是有些成事的人，也不知道事是如何成</p>
<p class="calibre1">的，也不知道事是如何败的。机会来临，这些人再冲上去，我只好在背</p>
<p class="calibre1">后默念，阿弥陀佛。</p>
<p class="calibre1">另一方面，我一直试图找几本适合中国管理者读的管理类书，不是那</p>
<p class="calibre1">些百度一下就可知的知识类书。</p>
</body>`;

    const result = normalizeHardWrappedParagraphs(html);
    expect(result).toContain(
      `<p class="calibre1">失败，在乎的是成事的人，怕的是有些成事的人，也不知道事是如何成的，也不知道事是如何败的。机会来临，这些人再冲上去，我只好在背后默念，阿弥陀佛。</p>`,
    );
    expect(result).toContain(
      `<p class="calibre1">另一方面，我一直试图找几本适合中国管理者读的管理类书，不是那些百度一下就可知的知识类书。</p>`,
    );
    expect(result.match(/<p /g)).toHaveLength(2);
  });

  test("leaves well-formed paragraphs alone", () => {
    const html = `<body>
<p>第一段结束。</p>
<p>第二段也结束。</p>
<p>第三段同样结束。</p>
</body>`;
    expect(normalizeHardWrappedParagraphs(html)).toBe(html);
  });

  test("does not merge short centered lines without punctuation", () => {
    const html = `<body>
<p>书札</p>
<p>家书</p>
<p>家训</p>
</body>`;
    expect(normalizeHardWrappedParagraphs(html)).toBe(html);
  });

  test("keeps anchors inline and preserves paragraphs with ids as boundaries", () => {
    const html = `<body>
<p class="c"><a id="p9"></a>做，稍稍认可能做到的人、乐观其成。次要目的是我想省事。我懒得唠</p>
<p class="c">叨，我不是敦煌，本性里，我话没那么多。我希望有本书，我交到伙伴</p>
<p class="c" id="p10">们手上，叮嘱他们常读。</p>
<p class="c">下一段结束。</p>
</body>`;
    const result = normalizeHardWrappedParagraphs(html);
    expect(result).toContain(
      `<p class="c"><a id="p9"></a>做，稍稍认可能做到的人、乐观其成。次要目的是我想省事。我懒得唠叨，我不是敦煌，本性里，我话没那么多。我希望有本书，我交到伙伴</p>`,
    );
    expect(result).toContain(`<p class="c" id="p10">们手上，叮嘱他们常读。</p>`);
  });

  test("does not merge paragraphs containing block or media content", () => {
    const html = `<body>
<p>这一段没有标点而且足够长的句子</p>
<p><img src="a.png" alt=""/></p>
<p>这一段也没有标点而且足够长的句子</p>
<p>下一段。</p>
</body>`;
    const result = normalizeHardWrappedParagraphs(html);
    expect(result).toContain(`<p><img src="a.png" alt=""/></p>`);
    expect(result).not.toContain(`这一段没有标点而且足够长的句子<img`);
    expect(result).toContain(`<p>这一段也没有标点而且足够长的句子下一段。</p>`);
  });

  test("inserts a space when joining hard-wrapped Latin words", () => {
    const html = `<body>
<p>this is a hard wrapped line that ends mid</p>
<p>sentence and continues here.</p>
</body>`;
    expect(normalizeHardWrappedParagraphs(html)).toContain(
      "ends mid sentence and continues here.",
    );
  });
});
