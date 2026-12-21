export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

export function ebookFileFromBytes(bytes: Uint8Array, title: string): File {
  return new File([toArrayBuffer(bytes)], `${title}.epub`, {
    type: "application/epub+zip",
  });
}
