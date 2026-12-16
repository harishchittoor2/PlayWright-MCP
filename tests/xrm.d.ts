declare const Xrm: {
  WebApi: {
    retrieveMultipleRecords: (
      entityLogicalName: string,
      options: string,
    ) => Promise<{ entities: Array<Record<string, string>> }>;
    createRecord: (
      entityLogicalName: string,
      data: Record<string, string>,
    ) => Promise<{ entityType: string; id: string }>;
  };
};