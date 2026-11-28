# WebUML

**English** | [日本語](README.ja.md)

A browser-based diagram editor with **28 diagram types**: ER, class, sequence, mind map and more. Work with AI on your design and make it visible in standard diagrams such as UML.

- **Use it now (no installation)**: https://www.ecq.jp/webuml/app/
- **Introduction page**: https://www.ecq.jp/webuml/
- **Chrome extension**: [Chrome Web Store](https://chromewebstore.google.com/detail/webuml/mdfangbmaioiahklnjoocofnbppbjfkf)

Your data stays in your browser. Server sync and AI chat are optional.

## ER diagrams: PK, FK and relations at a glance

Draw tables and columns (PK / FK / UQ / NOT NULL / AI) and relations (1:1, 1:N, N:M). Switch between logical and physical names, color each column, add notes, import a PostgreSQL `pg_dump`, and export DDL and table specifications (Excel). Drag from a handle to another table to create a relation; choose the column mapping to set a foreign key.

![ER diagram](docs/img/er.jpg)

## 28 diagram types

Pick the diagram that fits the job: data design, class design, processing flow, system structure. UML, SysML, business-design diagrams (ER, business flow, etc.) and mind maps are included.

| Class diagram | Sequence diagram |
| --- | --- |
| ![Class diagram](docs/img/class.jpg) | ![Sequence diagram](docs/img/sequence.jpg) |

| Use case diagram | System configuration diagram |
| --- | --- |
| ![Use case diagram](docs/img/usecase.jpg) | ![System configuration diagram](docs/img/network.jpg) |

| Mind map | Design with AI |
| --- | --- |
| ![Mind map](docs/img/mindmap.jpg) | ![AI chat](docs/img/ai.jpg) |

## Features

- **Easy to use**: select an item once and its common actions appear as icons; number keys run them too (1 edit, 2 color, 3 duplicate, 4 delete, 5 note). Double-click to edit; drag from a handle to another item to connect. Every diagram works the same way.
- **Color and details, item by item**: color any item, and write detailed design in Markdown per item or per diagram (F2).
- **Reuse across diagrams**: ER tables and class-diagram classes can be placed in several diagrams. Fix one, and every diagram that uses it follows.
- **Design with AI**: chat from inside the app with your own API key. The key is stored only in your browser.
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

The server (sharing and sync) and the admin console are not part of this repository. The app works fully without a server.

## License

- **Unmodified use as an app**: free for both personal and corporate (business) use. Redistribution and sale are prohibited.
- **Modifying the source code**: allowed for personal, non-commercial purposes only. Business use, commercial use and sale of modified versions are prohibited.
- See [LICENSE](./LICENSE) for details. This is not open source.

© 2026 ECQ.JP. All Rights Reserved.
