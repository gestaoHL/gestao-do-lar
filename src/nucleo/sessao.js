import { dados, supabase } from './supabase.js';

/** Registra o uso no banco (no máximo 1 vez por minuto) e encerra quando o banco disser que venceu. */
export function vigiarInatividade(aoVencer) {
  let ultimo = 0;
  let encerrado = false;
  const eventos = ['pointerdown', 'keydown', 'visibilitychange'];
  // Tela parada: pergunta ao banco sem renovar o prazo, para não deixar dados à vista.
  const relogio = setInterval(async () => {
    const ativa = await dados(supabase.rpc('sessao_ativa')).catch(() => true);
    if (!ativa && !encerrado) {
      parar();
      await aoVencer();
    }
  }, 60000);
  const parar = () => {
    encerrado = true;
    clearInterval(relogio);
    eventos.forEach((e) => removeEventListener(e, registrar));
  };
  async function registrar() {
    if (encerrado || Date.now() - ultimo < 60000) return;
    ultimo = Date.now();
    // Falha de rede não encerra: sem o banco não há dado a proteger na tela.
    const ativa = await dados(supabase.rpc('registrar_atividade')).catch(() => true);
    if (!ativa && !encerrado) {
      parar();
      await aoVencer();
    }
  }
  eventos.forEach((e) => addEventListener(e, registrar));
  return parar;
}
