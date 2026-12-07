// Node 里没有 IndexedDB。这里只实现 db.ts 用到的 put/get/transaction，
// 用 structuredClone 模拟 IndexedDB 的结构化克隆，测的是真实 saveSession / loadSession。
const stores = new Map()

const storeOf = (name) => {
  let store = stores.get(name)
  if (!store) {
    store = new Map()
    stores.set(name, store)
  }
  return store
}

const fakeDB = {
  async get(storeName, key) {
    const value = storeOf(storeName).get(key)
    return value === undefined ? undefined : structuredClone(value)
  },

  transaction(names) {
    const list = Array.isArray(names) ? names : [names]
    const writes = []
    return {
      objectStore(name) {
        if (!list.includes(name)) {
          throw new Error(`fake idb: store ${name} is not in this transaction`)
        }
        return {
          put(value) {
            writes.push(() => storeOf(name).set(value.id, structuredClone(value)))
          },
          clear() {
            writes.push(() => storeOf(name).clear())
          },
        }
      },
      // 等异步写入队列全部登记完再提交；saveSession 用 Promise.all([写入, tx.done])。
      done: new Promise((resolve) => {
        setTimeout(() => {
          for (const write of writes) write()
          resolve()
        }, 0)
      }),
    }
  },
}

export const openDB = async () => fakeDB
export default openDB
