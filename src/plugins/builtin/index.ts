import type { InstalledPlugin, PluginManifest } from '../types'
import ddlPostgres from './ddl-postgres.js?raw'
import erCode from './er-code.js?raw'
import excelSpec from './excel-spec.js?raw'
import importPostgres from './import-postgres.js?raw'
import migrationSql from './migration-sql.js?raw'
import manifests from './manifests.json'

// The app ships no plugins of its own: these are published through the marketplace (scripts/build-plugins.mjs
// turns manifests.json + the code files into public/plugins/*.webuml-plugin.json). This list only lets tests run the same code.
const CODE: Record<string, string> = {
  'ddl-postgres.js': ddlPostgres,
  'import-postgres.js': importPostgres,
  'er-code.js': erCode,
  'excel-spec.js': excelSpec,
  'migration-sql.js': migrationSql,
}

export const BUILTIN: InstalledPlugin[] = (manifests as { file: string; manifest: PluginManifest }[]).map(({ file, manifest }) => ({
  builtin: true,
  source: '',
  installedAt: 0,
  hash: '',
  granted: [],
  pkg: { ...manifest, code: CODE[file] },
}))
