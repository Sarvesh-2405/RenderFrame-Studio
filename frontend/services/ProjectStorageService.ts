/**
 * ProjectStorageService.ts
 * IndexedDB storage for project state, scenes, audio assets, and auto-save.
 */

import { Project, Scene, AudioSettings } from '../../shared/types';

const DB_NAME = 'RenderFrameStudioDB';
const DB_VERSION = 1;
const PROJECTS_STORE = 'projects';
const LAST_PROJECT_KEY = 'last_active_project_id';

export class ProjectStorageService {
  private static dbPromise: Promise<IDBDatabase> | null = null;

  private static getDB(): Promise<IDBDatabase> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('IndexedDB only available in browser'));
    }

    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = request.result;
          if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
            db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }

    return this.dbPromise;
  }

  public static async saveProject(project: Project): Promise<void> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, 'readwrite');
        const store = tx.objectStore(PROJECTS_STORE);
        const item = { ...project, updatedAt: Date.now() };
        store.put(item);

        tx.oncomplete = () => {
          try {
            localStorage.setItem(LAST_PROJECT_KEY, project.id);
          } catch (e) {}
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('[ProjectStorageService] Save error:', e);
    }
  }

  public static async loadProject(id: string): Promise<Project | null> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, 'readonly');
        const store = tx.objectStore(PROJECTS_STORE);
        const req = store.get(id);

        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn('[ProjectStorageService] Load error:', e);
      return null;
    }
  }

  public static async loadLastProject(): Promise<Project | null> {
    if (typeof window === 'undefined') return null;
    try {
      const lastId = localStorage.getItem(LAST_PROJECT_KEY);
      if (lastId) {
        return await this.loadProject(lastId);
      }
    } catch (e) {}
    return null;
  }

  public static async listProjects(): Promise<Array<{ id: string; name: string; updatedAt: number }>> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(PROJECTS_STORE, 'readonly');
        const store = tx.objectStore(PROJECTS_STORE);
        const req = store.getAll();

        req.onsuccess = () => {
          const list = (req.result || []).map((p: Project) => ({
            id: p.id,
            name: p.name,
            updatedAt: p.updatedAt
          }));
          resolve(list);
        };
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return [];
    }
  }

  public static exportProjectJSON(project: Project): void {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(project, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    a.setAttribute('download', `${project.name.toLowerCase().replace(/\s+/g, '-')}-project.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  public static importProjectJSON(file: File): Promise<Project> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target?.result as string);
          if (!parsed.htmlCode) {
            throw new Error('Invalid project JSON: missing htmlCode');
          }
          resolve(parsed as Project);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsText(file);
    });
  }
}

