const COURSE_JOB_KEY = "courseDownloadJob";
const COURSE_BUTTON_ID = "extension-course-download-button";

function getCurrentCourseId() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const candidate = parts.at(-2);
    return /^\d+$/.test(candidate || "") ? candidate : null;
}

function renderCourseDownloadStatus(job) {
    const button = document.getElementById(COURSE_BUTTON_ID);
    if (!button || !job) return;

    if (job.status === "running") {
        const current = job.activeTask?.label || job.lessons?.[job.lessonIndex]?.nome || "Preparando";
        const total = job.tasksTotal || "…";
        button.textContent = `Baixando ${job.completedCount}/${total} · ${current}`;
        button.title = `Curso: ${job.courseName || ""}`;
        button.disabled = true;
        button.style.opacity = "0.85";
    } else if (job.status === "paused_auth_required") {
        button.textContent = "Retomar downloads";
        button.title = job.message || "A autenticação precisa ser renovada.";
        button.disabled = false;
        button.style.opacity = "1";
    } else if (job.status === "completed") {
        button.textContent = `Concluído · ${job.completedCount} arquivos`;
        button.title = "Todos os arquivos foram baixados.";
        button.disabled = false;
        button.style.opacity = "1";
    } else if (job.status === "completed_with_errors") {
        button.textContent = `Concluído · ${job.failures?.length || 0} falhas`;
        button.title = "Clique novamente para executar o curso outra vez.";
        button.disabled = false;
        button.style.opacity = "1";
    } else if (job.status === "error") {
        button.textContent = "Tentar novamente";
        button.title = job.error || "Ocorreu um erro.";
        button.disabled = false;
        button.style.opacity = "1";
    }
}

// Adiciona o botão à página do curso. navigation-observer.js chama esta função
// novamente caso o React ainda não tenha criado #root.
function editCoursePage() {
    const root = document.querySelector("#root");
    if (!root) return false;

    let button = document.getElementById(COURSE_BUTTON_ID);
    if (button) return true;

    button = document.createElement("button");
    button.id = COURSE_BUTTON_ID;
    button.type = "button";
    button.textContent = "Baixar curso";

    Object.assign(button.style, {
        position: "fixed",
        bottom: "30px",
        right: "30px",
        zIndex: "999999",
        maxWidth: "min(420px, calc(100vw - 40px))",
        padding: "12px 20px",
        backgroundColor: "#ff4949",
        color: "#ffffff",
        border: "none",
        borderRadius: "8px",
        cursor: "pointer",
        boxShadow: "0 3px 12px rgba(0,0,0,.22)",
        fontSize: "14px",
        fontWeight: "600"
    });

    button.addEventListener("click", async () => {
        const courseId = getCurrentCourseId();
        if (!courseId) {
            alert("Não foi possível identificar o ID do curso nesta página.");
            return;
        }

        let token;
        try {
            token = localStorage.getItem("e-token");
        } catch (error) {
            console.error("Não foi possível ler o token:", error);
        }

        if (!token) {
            alert("Token não encontrado. Atualize a página do curso, aguarde o carregamento e tente novamente.");
            return;
        }

        button.disabled = true;
        button.textContent = "Preparando downloads...";

        try {
            const response = await chrome.runtime.sendMessage({
                type: "START_OR_RESUME_COURSE_DOWNLOAD",
                courseId,
                token
            });

            if (!response?.ok) {
                throw new Error(response?.error || "Não foi possível iniciar os downloads.");
            }

            button.textContent = response.resumed ? "Retomando downloads..." : "Downloads iniciados...";
        } catch (error) {
            alert(error.message || "Falha ao comunicar com a extensão.");
            button.textContent = "Baixar curso";
        } finally {
            try {
                const saved = await chrome.storage.local.get(COURSE_JOB_KEY);
                const job = saved[COURSE_JOB_KEY];
                if (job && job.courseId === getCurrentCourseId()) {
                    renderCourseDownloadStatus(job);
                } else {
                    button.disabled = false;
                }
            } catch {
                button.disabled = false;
            }
        }
    });

    root.appendChild(button);

    chrome.storage.local.get(COURSE_JOB_KEY).then(result => {
        const job = result[COURSE_JOB_KEY];
        if (job && job.courseId === getCurrentCourseId()) {
            renderCourseDownloadStatus(job);
        }
    }).catch(console.error);

    return true;
}

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[COURSE_JOB_KEY]) return;

    const job = changes[COURSE_JOB_KEY].newValue;
    if (!job || job.courseId !== getCurrentCourseId()) return;

    renderCourseDownloadStatus(job);
});
