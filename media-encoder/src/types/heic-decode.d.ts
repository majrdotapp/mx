declare module 'heic-decode' {
  interface DecodeInput {
    buffer: Buffer | Uint8Array
  }
  interface DecodedImage {
    width: number
    height: number
    data: Uint8ClampedArray
  }
  interface LazyImage {
    width: number
    height: number
    decode(): Promise<DecodedImage>
  }
  /** Decode the primary image (dimensions + RGBA pixels). */
  function decode(input: DecodeInput): Promise<DecodedImage>
  namespace decode {
    /**
     * Return one handle per image WITHOUT decoding pixels: `width`/`height` come from the
     * container header, pixels are produced lazily by `.decode()`. Call `.dispose()` to free
     * the underlying libheif resources.
     */
    function all(
      input: DecodeInput
    ): Promise<LazyImage[] & { dispose(): void }>
  }
  export = decode
}
