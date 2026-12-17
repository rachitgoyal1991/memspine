export type LockStatus = "proposed" | "locked" | "superseded";

export type LockLink = {
  type: string;
  path: string;
  anchor?: string;
};

export type DecisionLock = {
  id: string;
  title: string;
  status: LockStatus;
  repos: string[];
  supersedes: string[];
  links: LockLink[];
  created?: string;
  updated?: string;
  tags: string[];
  body: string;
  path: string;
};
