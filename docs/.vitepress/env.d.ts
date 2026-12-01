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
