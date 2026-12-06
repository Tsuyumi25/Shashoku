


import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { CHANNELS, type WritePageInput } from "@shared/ipc/channels";
import {
  createProject,
  createPage,
  deleteLayerParts,
  describeProjects,
  listInside,
  openProject,
  readPage,
  readProjectMeta,
  resolveExportFolder,
  scanLibrary,
  scanRoot,
  scanWorkspaces,
  writeExport,
  writePage,
  readThreads,
  writeThreads,
  writeProjectMeta,
} from "../lib/projectFs";

async function pickRoot(win: BrowserWindow | null): Promise<string | null> {
  if (!win) return null;
  const result = await dialog.showOpenDialog(win, {
    title: "選擇專案資料夾(內含原圖)",
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

async function pickWorkspace(win: BrowserWindow | null): Promise<string | null> {
  if (!win) return null;
  const result = await dialog.showOpenDialog(win, {
    title: "選擇要加入書庫的資料夾",
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

async function pickFontFolder(win: BrowserWindow | null): Promise<string | null> {
  if (!win) return null;
  const result = await dialog.showOpenDialog(win, {
    title: "選擇字體資料夾",
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
}

export function registerShashokuProjectHandlers(): void {
  ipcMain.handle(CHANNELS.pickRoot, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return pickRoot(win);
  });
  ipcMain.handle(CHANNELS.pickWorkspace, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return pickWorkspace(win);
  });
  ipcMain.handle(CHANNELS.pickFontFolder, (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    return pickFontFolder(win);
  });
  ipcMain.handle(CHANNELS.scanRoot, (_e, rootPath: string) => scanRoot(rootPath));
  ipcMain.handle(CHANNELS.scanLibrary, (_e, scanPoints: string[]) => scanLibrary(scanPoints));
  ipcMain.handle(CHANNELS.scanWorkspaces, (_e, roots: string[]) => scanWorkspaces(roots));
  ipcMain.handle(CHANNELS.listInside, (_e, path: string) => listInside(path));
  ipcMain.handle(CHANNELS.describeProjects, (_e, paths: string[]) => describeProjects(paths));
  ipcMain.handle(CHANNELS.createProject, (_e, rootPath: string) => createProject(rootPath));
  ipcMain.handle(CHANNELS.createPage, (_e, rootPath: string, sourceName: string) =>
    createPage(rootPath, sourceName),
  );
  ipcMain.handle(CHANNELS.openProject, (_e, rootPath: string) => openProject(rootPath));
  ipcMain.handle(CHANNELS.readProjectMeta, (_e, rootPath: string) => readProjectMeta(rootPath));
  ipcMain.handle(CHANNELS.readPage, (_e, pageDir: string) => readPage(pageDir));
  ipcMain.handle(CHANNELS.deleteLayerParts, (_e, pageDir: string, filenames: string[]) =>
    deleteLayerParts(pageDir, filenames),
  );
  ipcMain.handle(CHANNELS.writePage, (_e, pageDir: string, input: WritePageInput) =>
    writePage(pageDir, input),
  );
  ipcMain.handle(CHANNELS.writeProjectMeta, (_e, shashokuDir: string, metaRaw: string) =>
    writeProjectMeta(shashokuDir, metaRaw),
  );
  ipcMain.handle(CHANNELS.readThreads, (_e, shashokuDir: string) => readThreads(shashokuDir));
  ipcMain.handle(CHANNELS.writeThreads, (_e, shashokuDir: string, raw: string) =>
    writeThreads(shashokuDir, raw),
  );
  ipcMain.handle(
    CHANNELS.writeExport,
    (_e, rootPath: string, profileFolder: string, filename: string, bytes: Uint8Array) =>
      writeExport(rootPath, profileFolder, filename, bytes),
  );
  // Its own folder, which is the one the renderer already names on every other
  // call it makes about this project.
  ipcMain.handle(CHANNELS.openProjectFolder, (_e, rootPath: string) =>
    shell.openPath(rootPath),
  );
  // The path is composed here rather than taken whole, so the only thing the
  // renderer can ask to open is a folder belonging to a project it has open.
  ipcMain.handle(
    CHANNELS.openExportFolder,
    async (_e, rootPath: string, profileFolder: string) =>
      shell.openPath(await resolveExportFolder(rootPath, profileFolder)),
  );
}
