# Estratégia - Autodownloader

Extensão Chrome Manifest V3 para baixar, de forma sequencial, os materiais dos cursos do Estratégia que o usuário consegue acessar normalmente em sua conta.

## O que baixa

- O PDF normal de cada aula (`pdf`).
- Os vídeos em MP4 na maior resolução disponível (`720p`, `480p` ou `360p`, conforme os dados retornados pela API).
- Não baixa `pdf_grifado`, `pdf_simplificado`, slides, mapas mentais ou áudios.

## Organização

Os arquivos são salvos dentro da pasta padrão **Downloads** do Chrome:

```text
Downloads/
└── Nome do curso/
    ├── Aula 00 - Conteúdo da aula/
    │   ├── Material - Aula 00.pdf
    │   ├── 00 - Título do vídeo.mp4
    │   └── 01 - Outro vídeo.mp4
    └── Aula 01 - Conteúdo da aula/
        └── ...
```

Os downloads são sequenciais: o próximo arquivo só é iniciado quando o Chrome informa que o anterior terminou ou foi interrompido. A fila e o progresso são armazenados em `chrome.storage.local`. O token é mantido em `chrome.storage.session` e não é salvo junto com a fila.

## Instalação

1. Extraia o ZIP em uma pasta permanente.
2. Abra `chrome://extensions` no Chrome.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta extraída, aquela que contém diretamente o `manifest.json`.
6. Abra ou atualize a página de um curso do Estratégia.
7. Clique em **Baixar curso**.

## Atualização

Depois de substituir os arquivos, volte a `chrome://extensions` e clique no botão de atualizar da extensão. Atualize também a página do curso.

## Retomada

Se a autenticação da sessão deixar de estar disponível, o botão indicará **Retomar downloads**. Atualize/abra a página do curso para que o token seja capturado novamente e clique no botão.

## Observações

- O download é feito pelo gerenciador nativo do Chrome, diretamente para a pasta Downloads.
- As pastas são criadas pelo Chrome a partir do caminho relativo passado em `chrome.downloads.download`.
- As URLs assinadas dos vídeos podem expirar. Se um arquivo falhar, a fila registra a falha e prossegue para o próximo.
- O nome do curso e das aulas é sanitizado para remover caracteres proibidos em nomes de arquivos. Os acentos são preservados.
- A extensão não contorna DRM, controles de acesso ou restrições da plataforma; ela utiliza os links e permissões disponibilizados à sessão autenticada.

## Arquivos

- `manifest.json`: permissões, scripts de conteúdo e service worker.
- `background.js`: API, escolha de resolução, montagem dos caminhos e fila sequencial.
- `scripts/xhr-observer.js`: captura o token OAuth gerado pela página.
- `scripts/navigation-observer.js`: identifica as páginas e observa a renderização dinâmica.
- `scripts/buttons/download.js`: botão e status de download na página do curso.
- `scripts/buttons/panel.js`: aviso na área do aluno.
