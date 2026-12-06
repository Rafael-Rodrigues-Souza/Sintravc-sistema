/** O erro que a promessa lançou, ou `undefined` se ela deu certo. Para conferir o erro com `expect`. */
export function erroDe(promessa: Promise<unknown>): Promise<unknown> {
  return promessa.then(
    () => undefined,
    (e: unknown) => e,
  );
}
