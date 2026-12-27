# WebUML

**English** | [日本語](README.ja.md)

Developing with AI at full speed tends to become a black box. You cannot see what the AI designed, and the result drifts away from the requirements.

**WebUML is a browser-based diagram editor for designing together with AI: it makes the AI's design visible in world-standard diagrams such as UML.**
The goal is a joint design by a person and the AI. The deliverables are diagram code and Markdown specifications, which the next phases can use as they are.

**Requirements → the AI designs → a person reviews and fixes → approve → the AI builds and tests**

The source code is published on GitHub. Used unmodified as an app: free for both personal use and corporate (business) use (no redistribution or sale).

🆓 Free, business use OK　／　🔒 Runs locally: your diagrams stay in your browser　／　🤖 Two ways to use AI　／　📱 iPad and touch support　／　🌐 Japanese, English, Chinese

Draw **26 diagram types**: ER, class, sequence, mind map and more.

- **Use it now (no installation)**: https://www.ecq.jp/webuml/app/ (installable as a PWA)
- **Introduction page**: https://www.ecq.jp/webuml/
- **Introduction video (about 2 minutes)**: https://youtu.be/hFv5ze-4dC0
- **Setting up the AI**: https://www.ecq.jp/webuml/ai-setup.html
- **Chrome extension**: [Chrome Web Store](https://chromewebstore.google.com/detail/webuml/mdfangbmaioiahklnjoocofnbppbjfkf)

## Make the AI's design visible in world-standard diagrams

Tell it what you want to build in everyday words. The AI asks questions, organizes the requirements and draws the diagrams (ER, use case, class and more) together with detailed specifications in Markdown. Because you can see the contents, you notice any mismatch and fix it right away. There are two ways to use the AI.

| In-app AI chat | Connect your AI app |
| --- | --- |
| Design with your own API key, straight from the app. The key is stored only in your browser. Setup: [API-key chat](https://www.ecq.jp/webuml/ai-key.html) | Connect Claude Code, Codex, Cursor and other AI apps to the app you have open. No API key needed: run one command that the app shows. Everything stays on your computer. Setup: [Connect your AI app](https://www.ecq.jp/webuml/ai-connect.html) |

When you use an AI app such as Claude Code, the AI app itself may communicate with its provider.

Once the design is settled, press **Approve**. Only a person can approve. After that, the AI builds and tests only what changed since the approval, reading the diagram code and the Markdown specs as input.

![Design with AI](docs/img/ai.jpg)

## ER diagrams: PK, FK and relations at a glance

Draw tables and columns (PK / FK / UQ / NOT NULL / AI) and relations (1:1, 1:N, N:M). Switch between logical and physical names, color each column, add notes, import a PostgreSQL `pg_dump`, and export DDL and table specifications (Excel). Drag from a handle to another table to create a relation; choose the column mapping to set a foreign key.

![ER diagram](docs/img/er.jpg)

## 26 diagram types

Pick the diagram that fits the job: data design, class design, processing flow, system structure. UML, SysML, business-design diagrams (ER, business flow, etc.) and mind maps are included.

| Class diagram | Sequence diagram |
| --- | --- |
| ![Class diagram](docs/img/class.jpg) | ![Sequence diagram](docs/img/sequence.jpg) |

| Use case diagram | System configuration diagram |
| --- | --- |
| ![Use case diagram](docs/img/usecase.jpg) | ![System configuration diagram](docs/img/network.jpg) |

| Mind map |
| --- |
| ![Mind map](docs/img/mindmap.jpg) |

## Features

- **Easy to use**: select an item once and its common actions appear as icons; number keys run them too (1 edit, 2 color, 3 duplicate, 4 delete, 5 note). Double-click to edit; drag from a handle to another item to connect. Every diagram works the same way.
- **Color and details, item by item**: color any item, and write detailed design in Markdown per item or per diagram (F3).
- **Reuse across diagrams**: ER tables and class-diagram classes can be placed in several diagrams. Fix one, and every diagram that uses it follows.
- **Design with AI**: chat from inside the app with your own API key, or connect your own AI app. Review, fix and approve the result before the AI builds and tests it.
- **Local means on your device only**: your diagrams are saved only in your browser. Nothing is sent out, no account is needed, and it works offline.
- **Commits and branches**: commit changes and restore from history. Split an alternative into a branch and merge it back (works on your device alone, too).
- **Rich output**: PNG, SVG and PDF images; PlantUML, Mermaid, SysML v2 and Markdown text; Excel; DDL.
- **Projects are JSON files**: the `.webuml` format is plain text, easy to manage in Git and to diff.
- Optimized for **PC, iPad and touch**; **Japanese, English and Chinese**; installable as a **PWA**.

## Development

React 19 + TypeScript + Vite + @xyflow/react.

```sh
npm install
npm run dev        # dev server (http://localhost:5173/)
npm test           # tests
npm run build      # production build (dist/)
```

The app works fully without a server.

## License

- **Unmodified use as an app**: free for both personal and corporate (business) use. Redistribution and sale are prohibited.
- **Modifying the source code**: allowed for personal, non-commercial purposes only. Business use, commercial use and sale of modified versions are prohibited.
- See [LICENSE](./LICENSE) for details. This is not open source.

© 2026 ＥＣＱ合同会社. All Rights Reserved.
