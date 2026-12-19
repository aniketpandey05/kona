/** A folder somebody chose, as the browser would hand one over. */
export interface FakeDirectory {
  handle: FileSystemDirectoryHandle;
  /** The one file, or null where there is none. */
  text: string | null;
  writes: number;
  /** Thrown on the next look for the file, or on the next read of it. */
  failFinding: string | null;
  failReading: string | null;
  failWriting: string | null;
  permission: PermissionState;
}

export function fakeDirectory(name = 'MyDrive', text: string | null = null): FakeDirectory {
  const wrong = (kind: string) => new DOMException('It went wrong', kind);
  const directory: FakeDirectory = {
    text,
    writes: 0,
    failFinding: null,
    failReading: null,
    failWriting: null,
    permission: 'granted',
    handle: {
      name,
      kind: 'directory',
      queryPermission: async () => directory.permission,
      requestPermission: async () => (directory.permission = 'granted'),
      getFileHandle: async (_name: string, options?: { create?: boolean }) => {
        if (directory.failFinding) throw wrong(directory.failFinding);
        if (directory.text === null && !options?.create) throw wrong('NotFoundError');
        return {
          getFile: async () => {
            if (directory.failReading) throw wrong(directory.failReading);
            return { text: async () => directory.text ?? '' };
          },
          createWritable: async () => {
            let pending = '';
            return {
              write: async (more: string) => {
                if (directory.failWriting) throw wrong(directory.failWriting);
                pending += more;
              },
              close: async () => {
                directory.text = pending;
                directory.writes += 1;
              },
              abort: async () => undefined,
            };
          },
        };
      },
    } as unknown as FileSystemDirectoryHandle,
  };
  return directory;
}
