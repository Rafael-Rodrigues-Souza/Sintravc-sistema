// Hook Stop: avisa se as portas 3000 ou 3100 ficaram ocupadas
// (servidor do next esquecido aberto). Só mostra um aviso a quem usa:
// nunca bloqueia e nunca pede para o Claude continuar.
import { connect } from "node:net";

const PORTAS = [3000, 3100];

function ocupada(porta, host) {
  return new Promise((resolver) => {
    const socket = connect({ port: porta, host });
    const fim = (resultado) => {
      socket.destroy();
      resolver(resultado);
    };
    socket.setTimeout(500);
    socket.once("connect", () => fim(true));
    socket.once("timeout", () => fim(false));
    socket.once("error", () => fim(false));
  });
}

try {
  const resultados = await Promise.all(
    PORTAS.map(
      async (porta) =>
        (await ocupada(porta, "127.0.0.1")) || (await ocupada(porta, "::1")),
    ),
  );
  const presas = PORTAS.filter((_, i) => resultados[i]);
  if (presas.length > 0) {
    const lista = presas.join(" e ");
    process.stdout.write(
      JSON.stringify({
        systemMessage: `Aviso: porta ${lista} ocupada. Confira se ficou um servidor aberto (netstat -ano | findstr :${presas[0]} e taskkill /PID <pid> /T /F).`,
      }),
    );
  }
} catch {
  // Um aviso não pode atrapalhar: qualquer erro é ignorado.
}
process.exit(0);
