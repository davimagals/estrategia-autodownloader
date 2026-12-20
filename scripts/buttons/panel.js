
// Adicionar instrução na área do aluno
function editPanelCard() {

    // Evitar duplicação
    if (document.getElementById("extension-alert")) {
        return;
    }

    // Encontrar card "Estratégia Concursos (Antigo)"
    const card = [...document.querySelectorAll("div.vertical-card")]
        .find(card =>
            [...card.querySelectorAll("span.c-text-btn")]
                .some(span => span.textContent.trim() === "(Antigo)")
        );

    if(!card) {
        return;
    }

    // Adicionar o aviso
    const text = document.createTextNode("Use esta versão para baixar cursos completos.")
    const span = document.createElement("span");

    span.id = "extension-alert";
    span.classList.add("c-text-b2", "c-text-red");

    span.appendChild(text)
    card.lastElementChild.firstElementChild.appendChild(span);

    // Alterar o botão Acessar
    const button = card.lastElementChild.querySelector("button");

    Object.assign(button.style, {
        backgroundColor: "#ff4949",
        borderColor: "#ff4949",
    });
}
