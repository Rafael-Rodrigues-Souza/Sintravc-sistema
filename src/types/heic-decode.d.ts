// heic-decode 2.x não traz tipos. Só o que a Mídia usa (src/lib/midia/abrir-heic.ts).
declare module "heic-decode" {
  type ImagemDecodificada = { width: number; height: number; data: Uint8ClampedArray };
  type ImagemFechada = { width: number; height: number; decode(): Promise<ImagemDecodificada> };
  const heic: {
    all(entrada: { buffer: Uint8Array }): Promise<ImagemFechada[] & { dispose(): void }>;
  };
  export default heic;
}
