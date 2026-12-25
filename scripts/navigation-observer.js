function checkNavigation() {
    const url = new URL(window.location.href);

    const panelPage =
        url.hostname === "perfil.estrategia.com" &&
        url.pathname === "/area-do-aluno";

    if (panelPage) {
        editPanelCard();
    }

    const coursePage =
        url.hostname === "www.estrategiaconcursos.com.br" &&
        /^\/app\/dashboard\/cursos\/\d+\/aulas\/?$/.test(url.pathname);

    if (coursePage) {
        editCoursePage();
    }
}

window.addEventListener("popstate", checkNavigation);
window.addEventListener("hashchange", checkNavigation);

if (window.navigation) {
    window.navigation.addEventListener("currententrychange", checkNavigation);
}

// Alguns trechos da aplicação são renderizados depois de document_idle.
// O observador tenta novamente quando o React insere os elementos necessários.
const domObserver = new MutationObserver(() => checkNavigation());
if (document.documentElement) {
    domObserver.observe(document.documentElement, {
        childList: true,
        subtree: true
    });
}

checkNavigation();
