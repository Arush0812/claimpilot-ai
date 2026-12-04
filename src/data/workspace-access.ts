import { analysisOperations } from "./analyses";
import { db, localOperations, type WorkspaceDB } from "./db";
import type { Evidence } from "../domain/model";

type Operations = typeof localOperations &
  ReturnType<typeof analysisOperations>;
export type WorkspaceOperations = Operations;
export interface WorkspaceAccess {
  account: boolean;
  write<T>(
    operation: (actions: Operations, database: WorkspaceDB) => Promise<T>,
  ): Promise<T>;
  openEvidence(file: Evidence): Promise<Blob>;
}

export const localAccess: WorkspaceAccess = {
  account: false,
  write: (operation) =>
    operation({ ...localOperations, ...analysisOperations(db) }, db),
  async openEvidence(file) {
    if (!file.content) throw Error("The original file is unavailable.");
    return file.content;
  },
};
