export type ProvisionJob = {
  key: string;
  pin: string;
  name: string;
  displayName?: string;
  rename?: {
    checkedAt: number;
    originalMatched?: boolean;
    id?: number;
    sentAt?: number;
    result?: number;
    readAt?: number;
    verified?: boolean;
  };
  state: "queued" | "sent" | "acknowledged" | "verified" | "review";
  attempts: number;
  commandId?: number;
  sentAt?: number;
  result?: number;
};
export type Provisioning = {
  jobs?: ProvisionJob[];
  reservationsChecked?: boolean;
  auto?: boolean;
  baseline?: string[];
  checkedAt?: number;
  count?: number;
  countAt?: number;
  snapshot?: string[];
  snapshotAt?: number;
  infoId?: number;
  infoAt?: number;
  capacity?: number;
  readId?: number;
  readAt?: number;
  sequence?: number;
};
