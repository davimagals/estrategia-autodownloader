/*
 * Estratégia - Autodownloader
 * Gerencia a consulta do curso/aulas e a fila sequencial de downloads.
 * Todos os caminhos enviados a chrome.downloads são relativos à pasta Downloads.
 */

const API_BASE = "https://api.estrategiaconcursos.com.br";
const JOB_STORAGE_KEY = "courseDownloadJob";
const TOKEN_SESSION_KEY = "courseDownloadToken";

// Serializa alterações de estado para evitar condições de corrida entre
// mensagens, início de downloads e eventos chrome.downloads.onChanged.
let operationQueue = Promise.resolve();

function enqueueOperation(operation) {
    const result = operationQueue.then(operation, operation);
    operationQueue = result.catch(error => {
        console.error("Autodownloader: erro na fila de operações:", error);
    });
    return result;
}

async function readJob() {
    const stored = await chrome.storage.local.get(JOB_STORAGE_KEY);
    return stored[JOB_STORAGE_KEY] || null;
}

async function writeJob(job) {
    job.updatedAt = new Date().toISOString();
    await chrome.storage.local.set({ [JOB_STORAGE_KEY]: job });
}

async function readToken() {
    const stored = await chrome.storage.session.get(TOKEN_SESSION_KEY);
    return stored[TOKEN_SESSION_KEY] || null;
}

async function requestJson(path, token) {
    const response = await fetch(`${API_BASE}${path}`, {
        method: "GET",
        headers: {
            "Authorization": `Bearer ${token}`,
            "Accept": "application/json"
        },
        credentials: "include",
        cache: "no-store"
    });

    if (!response.ok) {
        throw new Error(`API respondeu HTTP ${response.status}: ${path}`);
    }

    let payload;
    try {
        payload = await response.json();
    } catch {
        throw new Error(`A API não retornou JSON válido: ${path}`);
    }

    if (!payload || !Object.prototype.hasOwnProperty.call(payload, "data")) {
        throw new Error(`Resposta sem a propriedade "data": ${path}`);
    }

    return payload.data;
}

// Preserva letras e acentos. Remove caracteres proibidos em nomes de arquivos
// do Windows, caracteres de controle, espaços duplicados e pontos finais.
function safePathSegment(value, maxLength = 100) {
    let result = String(value ?? "")
        .normalize("NFC")
        .replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^[. ]+|[. ]+$/g, "");

    result = result.slice(0, maxLength).trim().replace(/[. ]+$/g, "");

    if (!result) result = "Sem título";

    // Nomes reservados do Windows, mesmo quando acompanhados de extensão.
    if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(result)) {
        result = `_${result}`;
    }

    return result;
}

// Para o nome dos vídeos, mantém letras (inclusive acentuadas), números e
// espaços; pontuação e símbolos são convertidos em espaços.
function slugVideoTitle(value, fallback) {
    const title = String(value || fallback || "Vídeo")
        .normalize("NFC")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();

    return safePathSegment(title || fallback || "Vídeo", 110);
}

function lessonNumber(lesson, index) {
    const match = String(lesson?.nome || "").match(/\d+/);
    return (match ? match[0] : String(index)).padStart(2, "0");
}

function isAllowedUrl(value, kind) {
    try {
        const url = new URL(value);
        if (url.protocol !== "https:") return false;

        const host = url.hostname.toLowerCase();
        const allowedHost =
            host === "estrategiaconcursos.com.br" ||
            host.endsWith(".estrategiaconcursos.com.br");

        if (!allowedHost) return false;

        if (kind === "pdf") {
            return host === "api.estrategiaconcursos.com.br" &&
                url.pathname.startsWith("/api/aluno/pdf/");
        }

        if (kind === "video") {
            return host === "cdn.estrategiaconcursos.com.br" &&
                url.pathname.toLowerCase().endsWith(".mp4");
        }

        return false;
    } catch {
        return false;
    }
}

function selectHighestResolution(resolutions) {
    if (!resolutions || typeof resolutions !== "object" || Array.isArray(resolutions)) {
        return null;
    }

    const options = Object.entries(resolutions)
        .map(([label, url]) => ({
            label,
            height: Number.parseInt(label, 10),
            url
        }))
        .filter(item =>
            Number.isFinite(item.height) &&
            item.height <= 480 &&
            isAllowedUrl(item.url, "video")
        )
        .sort((a, b) => b.height - a.height);

    return options[0] || null;
}

function makeLessonTasks(detail, basicLesson, index, courseFolder) {
    const tasks = [];
    const number = lessonNumber(basicLesson, index);
    const content = safePathSegment(
        detail.conteudo || basicLesson.conteudo || basicLesson.nome,
        105
    );
    const lessonFolder = safePathSegment(`Aula ${number} - ${content}`, 145);
    const relativeFolder = `${courseFolder}/${lessonFolder}`;

    // Somente o PDF normal. pdf_grifado e pdf_simplificado são ignorados.
    if (isAllowedUrl(detail.pdf, "pdf")) {
        tasks.push({
            key: `pdf:${basicLesson.id}`,
            kind: "pdf",
            label: `PDF - Aula ${number}`,
            url: detail.pdf,
            filename: `${relativeFolder}/Material - Aula ${number}.pdf`,
            requiresBearer: true
        });
    }

    const videos = Array.isArray(detail.videos) ? detail.videos : [];
    let sequence = 0;

    for (const video of videos) {
        const selected = selectHighestResolution(video?.resolucoes);
        if (!selected) continue;

        const title = slugVideoTitle(video?.titulo, `Vídeo ${video?.id ?? sequence + 1}`);
        const prefix = String(sequence).padStart(2, "0");

        tasks.push({
            key: `video:${video?.id ?? `${basicLesson.id}:${sequence}`}`,
            kind: "video",
            label: `${prefix} - ${title}`,
            url: selected.url,
            filename: `${relativeFolder}/${prefix} - ${title}.mp4`,
            resolution: selected.label,
            requiresBearer: false
        });

        sequence++;
    }

    return tasks;
}

async function startChromeDownload(task) {
    const options = {
        url: task.url,
        filename: task.filename,
        conflictAction: "uniquify",
        saveAs: false
    };

    if (task.requiresBearer) {
        const token = await readToken();
        if (!token) {
            const error = new Error("Sessão de autenticação ausente. Clique em Baixar/Retomar na página do curso.");
            error.code = "AUTH_REQUIRED";
            throw error;
        }

        options.headers = [{
            name: "Authorization",
            value: `Bearer ${token}`
        }];
    }

    return chrome.downloads.download(options);
}

function recordFailure(job, label, reason) {
    job.failures.push({
        file: label,
        reason: String(reason || "Download interrompido"),
        at: new Date().toISOString()
    });
}

async function finishActiveDownload(job, state, errorReason = "") {
    const task = job.activeTask;
    if (!task) return;

    if (state === "complete") {
        job.completedCount++;
    } else {
        recordFailure(job, task.filename, errorReason || "Download interrompido");
    }

    job.activeDownloadId = null;
    job.activeTask = null;
    job.taskIndex++;
    await writeJob(job);
}

async function reconcileActiveDownload(job) {
    if (job.activeDownloadId == null) return false;

    const [item] = await chrome.downloads.search({ id: job.activeDownloadId });

    if (!item) {
        recordFailure(job, job.activeTask?.filename || "Arquivo desconhecido", "O download não foi encontrado no gerenciador do Chrome.");
        job.activeDownloadId = null;
        job.activeTask = null;
        job.taskIndex++;
        await writeJob(job);
        return false;
    }

    if (item.state === "complete" || item.state === "interrupted") {
        await finishActiveDownload(job, item.state, item.error || item.state);
        return false;
    }

    // Ainda está em andamento. Não iniciar outro arquivo.
    return true;
}

async function pumpJob() {
    let job = await readJob();
    if (!job || job.status !== "running") return;

    // Se havia um download ativo antes de o service worker ser suspenso,
    // consulta o estado real antes de decidir o que fazer.
    if (job.activeDownloadId != null) {
        const stillActive = await reconcileActiveDownload(job);
        if (stillActive) return;
        job = await readJob();
        if (!job || job.status !== "running") return;
    }

    while (job && job.status === "running") {
        if (job.lessonIndex >= job.lessons.length) {
            job.status = job.failures.length ? "completed_with_errors" : "completed";
            job.finishedAt = new Date().toISOString();
            await writeJob(job);
            await chrome.storage.session.remove(TOKEN_SESSION_KEY);
            console.info("Autodownloader: processamento finalizado.", {
                completed: job.completedCount,
                failures: job.failures.length
            });
            return;
        }

        const lesson = job.lessons[job.lessonIndex];

        if (!job.lessonLoaded) {
            const token = await readToken();
            if (!token) {
                job.status = "paused_auth_required";
                job.message = "A autenticação expirou ou a sessão do navegador foi reiniciada. Reabra o curso e clique em Retomar.";
                await writeJob(job);
                return;
            }

            try {
                console.info(`Autodownloader: consultando ${lesson.nome} (${lesson.id}).`);
                const detail = await requestJson(`/api/aluno/aula/${lesson.id}`, token);
                const tasks = makeLessonTasks(detail, lesson, job.lessonIndex, job.courseFolder);

                job.currentTasks = tasks;
                job.taskIndex = 0;
                job.lessonLoaded = true;
                job.tasksTotal += tasks.length;
                job.currentLessonTaskCount = tasks.length;
                await writeJob(job);
            } catch (error) {
                if (error?.code === "AUTH_REQUIRED") {
                    job.status = "paused_auth_required";
                    job.message = error.message;
                    await writeJob(job);
                    return;
                }

                recordFailure(job, lesson.nome, `Não foi possível obter os dados da aula: ${error.message}`);
                job.lessonIndex++;
                job.lessonLoaded = false;
                job.currentTasks = [];
                job.taskIndex = 0;
                await writeJob(job);
                job = await readJob();
                continue;
            }
        }

        if (job.taskIndex >= job.currentTasks.length) {
            job.lessonIndex++;
            job.lessonLoaded = false;
            job.currentTasks = [];
            job.currentLessonTaskCount = 0;
            job.taskIndex = 0;
            await writeJob(job);
            job = await readJob();
            continue;
        }

        const task = job.currentTasks[job.taskIndex];

        // Guarda a tarefa antes de pedir ao Chrome para iniciar o download.
        job.activeTask = task;
        job.activeDownloadId = null;
        await writeJob(job);

        try {
            const downloadId = await startChromeDownload(task);
            job.activeDownloadId = downloadId;
            await writeJob(job);

            // Protege contra um download muito rápido cujo evento complete
            // possa ocorrer antes da persistência do ID.
            const stillActive = await reconcileActiveDownload(job);
            if (stillActive) return;

            job = await readJob();
            continue;
        } catch (error) {
            if (error?.code === "AUTH_REQUIRED") {
                job.status = "paused_auth_required";
                job.message = error.message;
                job.activeTask = null;
                await writeJob(job);
                return;
            }

            recordFailure(job, task.filename, `Não foi possível iniciar o download: ${error.message}`);
            job.activeDownloadId = null;
            job.activeTask = null;
            job.taskIndex++;
            await writeJob(job);
            job = await readJob();
        }
    }
}

async function createOrResumeCourse(courseId, token) {
    if (!/^\d+$/.test(courseId)) {
        throw new Error("ID do curso inválido.");
    }
    if (!token) {
        throw new Error("Token de autenticação não encontrado. Atualize a página do curso e tente novamente.");
    }

    await chrome.storage.session.set({ [TOKEN_SESSION_KEY]: token });

    let existing = await readJob();

    if (existing?.status === "running") {
        if (existing.courseId !== courseId) {
            throw new Error("Outro curso já está sendo baixado. Aguarde a conclusão antes de iniciar outro.");
        }

        // Se a sessão do navegador foi reiniciada, o estado pode continuar
        // marcado como running, embora o token de sessão já tenha sido apagado.
        const previousToken = await readToken();
        if (!previousToken) {
            existing.status = "paused_auth_required";
            existing.message = "A sessão precisa ser autenticada novamente.";
            await writeJob(existing);
        } else {
            await pumpJob();
            return {
                ok: true,
                resumed: true,
                courseName: existing.courseName,
                lessonsCount: existing.lessons.length
            };
        }
    }

    if (existing?.status === "paused_auth_required" && existing.courseId === courseId) {
        existing.status = "running";
        existing.message = "Retomando downloads...";
        await writeJob(existing);
        await pumpJob();
        return {
            ok: true,
            resumed: true,
            courseName: existing.courseName,
            lessonsCount: existing.lessons.length
        };
    }

    const course = await requestJson(`/api/aluno/curso/${courseId}`, token);
    if (!Array.isArray(course?.aulas)) {
        throw new Error("A lista de aulas não foi encontrada na resposta do curso.");
    }

    const lessons = course.aulas
        .filter(lesson => lesson && lesson.id != null && lesson.is_disponivel !== false)
        .map(lesson => ({
            id: String(lesson.id),
            nome: String(lesson.nome || "Aula"),
            conteudo: String(lesson.conteudo || "")
        }));

    if (!lessons.length) {
        throw new Error("O curso não possui aulas disponíveis para processar.");
    }

    const job = {
        courseId,
        courseName: String(course.nome || "Curso"),
        courseFolder: safePathSegment(course.nome || "Curso", 100),
        lessons,
        lessonIndex: 0,
        lessonLoaded: false,
        currentTasks: [],
        currentLessonTaskCount: 0,
        taskIndex: 0,
        tasksTotal: 0,
        completedCount: 0,
        activeDownloadId: null,
        activeTask: null,
        failures: [],
        status: "running",
        message: "Preparando downloads...",
        startedAt: new Date().toISOString(),
        finishedAt: null
    };

    await writeJob(job);
    await pumpJob();

    return {
        ok: true,
        resumed: false,
        courseName: job.courseName,
        lessonsCount: lessons.length
    };
}

function isTrustedCoursePage(sender) {
    try {
        const url = new URL(sender.url || "");
        return url.protocol === "https:" &&
            url.hostname === "www.estrategiaconcursos.com.br" &&
            /^\/app\/dashboard\/cursos\/\d+\/aulas\/?$/.test(url.pathname);
    } catch {
        return false;
    }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "START_OR_RESUME_COURSE_DOWNLOAD") return;

    if (!isTrustedCoursePage(sender)) {
        sendResponse({ ok: false, error: "A solicitação veio de uma página não autorizada." });
        return;
    }

    enqueueOperation(() => createOrResumeCourse(
        String(message.courseId || ""),
        String(message.token || "")
    ))
        .then(result => sendResponse(result))
        .catch(error => sendResponse({ ok: false, error: error.message }));

    return true;
});

// Listener registrado no escopo superior: o Chrome pode acordar o service
// worker quando um download monitorado muda para complete/interrupted.
chrome.downloads.onChanged.addListener(delta => {
    if (!delta.state) return;
    const newState = delta.state.current;
    if (newState !== "complete" && newState !== "interrupted") return;

    enqueueOperation(async () => {
        const job = await readJob();
        if (!job || job.status !== "running" || job.activeDownloadId !== delta.id) return;

        await finishActiveDownload(job, newState, delta.error?.current || "");
        await pumpJob();
    }).catch(error => console.error("Autodownloader: falha ao processar evento de download:", error));
});

// Recupera o estado quando o Chrome inicia. Se a sessão de autenticação não
// existir mais, o processo é pausado e poderá ser retomado pela página do curso.
chrome.runtime.onStartup.addListener(() => {
    enqueueOperation(async () => {
        const job = await readJob();
        if (!job || job.status !== "running") return;

        if (job.activeDownloadId != null) {
            const stillActive = await reconcileActiveDownload(job);
            if (stillActive) return;
            // reconcileActiveDownload pode ter atualizado taskIndex/activeTask.
            job = await readJob();
            if (!job || job.status !== "running") return;
        }

        const token = await readToken();
        if (!token) {
            job.status = "paused_auth_required";
            job.message = "O Chrome foi reiniciado. Reabra o curso e clique em Retomar para continuar.";
            await writeJob(job);
            return;
        }

        await pumpJob();
    }).catch(error => console.error("Autodownloader: erro na recuperação:", error));
});
