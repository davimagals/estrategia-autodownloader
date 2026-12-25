// Adicionar instrução na área do aluno.
function editPanelCard() {
    if (document.getElementById("extension-alert")) return true;

    const card = [...document.querySelectorAll("div.vertical-card")]
        .find(item => [...item.querySelectorAll("span.c-text-btn")]
            .some(span => span.textContent.trim() === "(Antigo)"));

    if (!card) return false;

    const cardFooter = card.lastElementChild;
    const textContainer = cardFooter?.firstElementChild;
    const button = cardFooter?.querySelector("button");

    if (!cardFooter || !textContainer || !button) return false;

    const span = document.createElement("span");
    span.id = "extension-alert";
    span.classList.add("c-text-b2", "c-text-red");
    span.textContent = "Use esta versão para baixar cursos completos.";
    textContainer.appendChild(span);

    Object.assign(button.style, {
        backgroundColor: "#ff4949",
        borderColor: "#ff4949"
    });

    return true;
}
