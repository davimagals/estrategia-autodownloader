
// Verificar navegação
function checkNavigation() {
    const url = new URL(window.location.href);

    // Adicionar instrução na área do aluno
    const panelPage =
        url.hostname === "perfil.estrategia.com" &&
        url.pathname === "/area-do-aluno";
    
    if (panelPage) {
        editPanelCard();
    }

    // #davi Configurar download botão na página de um curso
    const coursePage =
        url.hostname === "www.estrategiaconcursos.com.br" &&
        /^\/app\/dashboard\/cursos\/\d+\/aulas\/?$/.test(url.pathname);
    
    if (coursePage) {
        editCoursePage();
    }
}

// Detecta navegação pelo histórico
window.addEventListener("popstate", checkNavigation);

// Detecta mudanças de hash
window.addEventListener("hashchange", checkNavigation);

// Detecta navegação dinâmica
if (window.navigation) {
    window.navigation.addEventListener(
        "currententrychange",
        checkNavigation
    );
}

// Observa alterações no DOM
const navigationObserver = new MutationObserver(() => {
    checkNavigation();
});
navigationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
});

// Verificação inicial
checkNavigation();