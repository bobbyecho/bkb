import { timingSafeEqual } from 'node:crypto';
import type { Project } from '@bkb/protocol';
import type { sdkHelloSchema } from '@bkb/protocol';
import type { z } from 'zod';
export type SdkHello = z.infer<typeof sdkHelloSchema>;
export interface SdkAuthorization {
  project: Project;
  valid(): boolean;
}
export type AuthorizeSdk = (hello: SdkHello) => SdkAuthorization | undefined;
export function sameToken(expected: string, supplied: string): boolean {
  const one = Buffer.from(expected);
  const two = Buffer.from(supplied);
  return one.length === two.length && timingSafeEqual(one, two);
}
export function authorizeLocal(
  projects: ReadonlyMap<string, Project>,
  hello: SdkHello,
): SdkAuthorization | undefined {
  const project = [...projects.values()].find(
    (project) => project.id === hello.projectId && sameToken(project.token, hello.token),
  );
  return project
    ? {
        project,
        valid: () =>
          projects.get(project.workspaceId) === project && sameToken(project.token, hello.token),
      }
    : undefined;
}
