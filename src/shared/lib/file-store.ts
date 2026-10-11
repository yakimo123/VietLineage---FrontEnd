/** Browser-only binary storage. Scope separates personal files from shared clan material. */
export interface StoredLocalFile<T = unknown> {
  key: string;
  scope: string;
  id: string;
  blob: Blob;
  name: string;
  metadata: T;
}
function openFiles(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(
        new Error('Trình duyệt không hỗ trợ lưu tệp. Vui lòng mở bằng Chrome, Edge hoặc Firefox.'),
      );
      return;
    }
    const request = indexedDB.open('vietlineage-local-files', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', { keyPath: 'key' });
      store.createIndex('scope', 'scope');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Không mở được bộ nhớ tệp trên thiết bị.'));
    request.onblocked = () => reject(new Error('Đóng các tab VietLineage cũ rồi thử lưu lại.'));
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openFiles();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('files', mode);
    const request = action(tx.objectStore('files'));
    tx.oncomplete = () => {
      database.close();
      resolve(request.result);
    };
    tx.onabort = tx.onerror = () => {
      database.close();
      reject(
        new Error(
          'Không lưu hoặc đọc được tệp. Kiểm tra dung lượng và quyền lưu trữ của trình duyệt.',
        ),
      );
    };
  });
}
export async function saveLocalFile<T>(
  scope: string,
  id: string,
  file: File,
  metadata: T,
): Promise<void> {
  if (!scope || !id || !file.size) throw new Error('Tệp hoặc phạm vi lưu trữ không hợp lệ.');
  const record: StoredLocalFile<T> = {
    key: `${scope}:${id}`,
    scope,
    id,
    blob: file,
    name: file.name,
    metadata,
  };
  await transaction('readwrite', (store) => store.put(record));
}
export async function readLocalFile<T = unknown>(
  scope: string,
  id: string,
): Promise<StoredLocalFile<T> | undefined> {
  return transaction('readonly', (store) => store.get(`${scope}:${id}`));
}
export async function listLocalFiles<T = unknown>(scope: string): Promise<StoredLocalFile<T>[]> {
  return transaction('readonly', (store) => store.index('scope').getAll(scope));
}
export async function removeLocalFile(scope: string, id: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(`${scope}:${id}`));
}
