// Monta elementos. Textos entram sempre como nós de texto, nunca como HTML.
export function el(tag, atributos = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (nome.startsWith('on')) no.addEventListener(nome.slice(2), valor);
    else if (valor !== false && valor != null) no.setAttribute(nome, valor === true ? '' : valor);
  }
  no.append(...filhos.flat(Infinity).filter((f) => f !== false && f != null));
  return no;
}

export function campo(rotulo, atributos) {
  const entrada = el('input', atributos);
  return { entrada, no: el('label', {}, rotulo, entrada) };
}

export function selecao(rotulo, opcoes, atual) {
  const entrada = el('select', {}, opcoes.map(([v, t]) => el('option', { value: v, selected: v === atual }, t)));
  return { entrada, no: el('label', {}, rotulo, entrada) };
}

/** Formulário com botão travado durante o envio e erro anunciado na própria tela. */
export function formulario(botao, aoEnviar, ...filhos) {
  const erro = el('p', { class: 'erro', role: 'alert' });
  const enviar = el('button', { type: 'submit', class: 'principal' }, botao);
  return el('form', {
    onsubmit: async (evento) => {
      evento.preventDefault();
      erro.textContent = '';
      enviar.disabled = true;
      try {
        await aoEnviar();
      } catch (e) {
        erro.textContent = e.message;
      } finally {
        enviar.disabled = false;
      }
    },
  }, ...filhos, erro, enviar);
}
