/**
 * Roda a tarefa e mede a maior parada do processo (ms): o tempo em que o site não responderia a ninguém (E95).
 */
export async function medindoParadas<T>(tarefa: () => Promise<T>): Promise<{ resultado: T; maiorParada: number }> {
  let maiorParada = 0;
  let ultima = performance.now();
  const marcar = () => {
    const agora = performance.now();
    maiorParada = Math.max(maiorParada, agora - ultima);
    ultima = agora;
  };
  const relogio = setInterval(marcar, 20);
  try {
    const resultado = await tarefa();
    marcar();
    return { resultado, maiorParada };
  } finally {
    clearInterval(relogio);
  }
}
