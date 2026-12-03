declare module "markdown-it-task-lists" {
  interface TaskListOptions {
    enabled?: boolean;
    label?: boolean;
    labelAfter?: boolean;
  }

  export default function taskLists(
    md: unknown,
    options?: TaskListOptions,
  ): void;
}

declare module "*.css" {
  const content: string;

  export default content;
}

declare module "*.vue" {
  import { type DefineComponent } from "vue";

  const component: DefineComponent;

  export default component;
}
