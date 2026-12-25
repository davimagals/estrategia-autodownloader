(() => {
    // Captura o token OAuth gerado pela própria página e o mantém no localStorage
    // do site, de onde o script de conteúdo poderá obtê-lo ao clicar em Baixar.
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function(method, url, ...args) {
        this._extensionXhrInfo = {
            method,
            url: String(url),
            startedAt: Date.now()
        };

        return originalOpen.call(this, method, url, ...args);
    };

    XMLHttpRequest.prototype.send = function(body) {
        const xhr = this;

        xhr.addEventListener("loadend", () => {
            const info = xhr._extensionXhrInfo;
            if (!info) return;

            let requestUrl;
            try {
                requestUrl = new URL(info.url, window.location.href);
            } catch {
                return;
            }

            if (
                requestUrl.hostname !== "www.estrategiaconcursos.com.br" ||
                requestUrl.pathname !== "/oauth/token/"
            ) {
                return;
            }

            if (xhr.status < 200 || xhr.status >= 300) return;

            try {
                const raw = xhr.responseType === "json" ? xhr.response : xhr.responseText;
                const data = typeof raw === "string" ? JSON.parse(raw) : raw;

                if (data && typeof data.access_token === "string" && data.access_token) {
                    localStorage.setItem("e-token", data.access_token);
                }
            } catch (error) {
                console.warn("Estratégia Autodownloader: não foi possível capturar o token OAuth.", error);
            }
        }, { once: true });

        return originalSend.call(this, body);
    };
})();
