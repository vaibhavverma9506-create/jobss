import mongoose from 'mongoose';

function getNested(obj, path) {
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function setNested(obj, path, value) {
  const parts = path.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!curr[parts[i]] || typeof curr[parts[i]] !== 'object') {
      curr[parts[i]] = {};
    }
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = value;
}

function matchesCondition(doc, condKey, condVal) {
  if (condKey === '$or') {
    return condVal.some((sub) => matchesFilter(doc, sub));
  }
  const actual = getNested(doc, condKey);

  if (condVal && typeof condVal === 'object' && !Array.isArray(condVal) && !(condVal instanceof Date) && !(condVal instanceof mongoose.Types.ObjectId)) {
    if ('$in' in condVal) {
      const list = condVal.$in.map((v) => (v instanceof mongoose.Types.ObjectId ? String(v) : v));
      const val = actual instanceof mongoose.Types.ObjectId ? String(actual) : actual;
      if (!list.includes(val)) return false;
    }
    if ('$ne' in condVal) {
      if (String(actual) === String(condVal.$ne)) return false;
    }
    if ('$gte' in condVal) {
      if (actual == null || new Date(actual).getTime() < new Date(condVal.$gte).getTime()) return false;
    }
    if ('$lte' in condVal) {
      if (actual == null || new Date(actual).getTime() > new Date(condVal.$lte).getTime()) return false;
    }
    if ('$regex' in condVal) {
      const rx = new RegExp(condVal.$regex, condVal.$options || '');
      if (Array.isArray(actual)) {
        if (!actual.some((item) => rx.test(String(item)))) return false;
      } else if (!rx.test(String(actual || ''))) {
        return false;
      }
    }
    return true;
  }

  if (actual instanceof mongoose.Types.ObjectId || condVal instanceof mongoose.Types.ObjectId) {
    return String(actual) === String(condVal);
  }
  if (Array.isArray(actual)) {
    return actual.includes(condVal);
  }
  return actual === condVal;
}

function matchesFilter(doc, filter = {}) {
  for (const [k, v] of Object.entries(filter)) {
    if (!matchesCondition(doc, k, v)) return false;
  }
  return true;
}

const UNIQUE_KEYS = {
  Admin: [['singletonKey']],
  User: [['email']],
  Job: [['dedupeHash']],
  Application: [['dedupeKey']],
  EmailReply: [['gmailMessageId']],
  ExecutionLock: [['lockName']],
  APIUsage: [['provider', 'dateKey']],
  AgentSettings: [['singletonKey']]
};

export function installInMemoryMongooseStore(models) {
  const store = new Map();
  for (const name of Object.keys(models)) {
    store.set(name, []);
  }

  function resetAll() {
    for (const key of store.keys()) {
      store.set(key, []);
    }
  }

  function checkUniques(modelName, candidate, ignoreId = null) {
    const keys = UNIQUE_KEYS[modelName] || [];
    const list = store.get(modelName) || [];
    for (const compound of keys) {
      const dup = list.find((item) => {
        if (ignoreId && String(item._id) === String(ignoreId)) return false;
        return compound.every((field) => {
          const a = getNested(item, field);
          const b = getNested(candidate, field);
          return a !== undefined && b !== undefined && String(a) === String(b);
        });
      });
      if (dup) {
        const err = new Error(`E11000 duplicate key error on ${modelName}`);
        err.code = 11000;
        err.keyValue = Object.fromEntries(compound.map((f) => [f, getNested(candidate, f)]));
        throw err;
      }
    }
  }

  function wrapDoc(modelName, Model, raw) {
    // Hydrate using Mongoose model defaults, then merge raw data
    const hydrated = new Model(raw).toObject();
    const doc = { ...hydrated, ...raw };
    if (!doc._id) doc._id = new mongoose.Types.ObjectId();
    if (!doc.createdAt) doc.createdAt = new Date();
    doc.updatedAt = new Date();

    const proxy = new Proxy(doc, {
      get(target, prop) {
        if (prop === 'save') {
          return async () => {
            target.updatedAt = new Date();
            const list = store.get(modelName);
            const idx = list.findIndex((i) => String(i._id) === String(target._id));
            checkUniques(modelName, target, target._id);
            if (idx >= 0) {
              list[idx] = { ...target };
            } else {
              list.push({ ...target });
            }
            return proxy;
          };
        }
        if (prop === 'toObject') {
          return () => ({ ...target });
        }
        return target[prop];
      },
      set(target, prop, val) {
        target[prop] = val;
        return true;
      }
    });

    return proxy;
  }

  function makeQuery(modelName, Model, initialItems, isSingle = false) {
    let sortSpec = null;
    let skipCount = 0;
    let limitCount = null;
    let populateFields = [];

    const resolveItems = async () => {
      let arr = [...initialItems];
      if (sortSpec) {
        const entries = Object.entries(sortSpec);
        arr.sort((a, b) => {
          for (const [field, dir] of entries) {
            const av = getNested(a, field);
            const bv = getNested(b, field);
            const aNorm = av instanceof Date ? av.getTime() : av ?? 0;
            const bNorm = bv instanceof Date ? bv.getTime() : bv ?? 0;
            if (aNorm < bNorm) return -1 * dir;
            if (aNorm > bNorm) return 1 * dir;
          }
          return 0;
        });
      }
      if (skipCount > 0) arr = arr.slice(skipCount);
      if (limitCount !== null) arr = arr.slice(0, limitCount);

      // Minimal populate support for Resume / Job / SuggestedDraft
      for (const pop of populateFields) {
        const refMap = {
          jobId: 'Job',
          resumeId: 'Resume',
          suggestedDraftId: 'EmailDraft'
        };
        const targetModel = refMap[pop];
        if (!targetModel) continue;
        const targetList = store.get(targetModel) || [];
        arr = arr.map((item) => {
          const refId = item[pop];
          if (!refId) return item;
          const found = targetList.find((t) => String(t._id) === String(refId));
          return found ? { ...item, [pop]: { ...found } } : item;
        });
      }

      const wrapped = arr.map((item) => wrapDoc(modelName, Model, item));
      return isSingle ? (wrapped[0] || null) : wrapped;
    };

    const queryObj = {
      sort(spec) {
        sortSpec = spec;
        return queryObj;
      },
      skip(n) {
        skipCount = n;
        return queryObj;
      },
      limit(n) {
        limitCount = n;
        return queryObj;
      },
      lean() {
        return queryObj;
      },
      select() {
        return queryObj;
      },
      populate(field) {
        populateFields.push(field);
        return queryObj;
      },
      then(resolve, reject) {
        return resolveItems().then(resolve, reject);
      }
    };

    return queryObj;
  }

  for (const [modelName, Model] of Object.entries(models)) {
    Model.find = (filter = {}) => {
      const list = (store.get(modelName) || []).filter((d) => matchesFilter(d, filter));
      return makeQuery(modelName, Model, list, false);
    };

    Model.findOne = (filter = {}) => {
      const list = (store.get(modelName) || []).filter((d) => matchesFilter(d, filter));
      return makeQuery(modelName, Model, list, true);
    };

    Model.findById = (id) => {
      if (!id) return makeQuery(modelName, Model, [], true);
      const list = (store.get(modelName) || []).filter((d) => String(d._id) === String(id));
      return makeQuery(modelName, Model, list, true);
    };

    Model.countDocuments = async (filter = {}) => {
      return (store.get(modelName) || []).filter((d) => matchesFilter(d, filter)).length;
    };

    Model.create = async (payload) => {
      const instance = new Model(payload).toObject();
      if (!instance._id) instance._id = new mongoose.Types.ObjectId();
      instance.createdAt = instance.createdAt || new Date();
      instance.updatedAt = new Date();
      checkUniques(modelName, instance);
      store.get(modelName).push(instance);
      return wrapDoc(modelName, Model, instance);
    };

    Model.updateOne = async (filter, update) => {
      const list = store.get(modelName) || [];
      const found = list.find((d) => matchesFilter(d, filter));
      if (!found) return { modifiedCount: 0 };
      applyUpdate(found, update);
      return { modifiedCount: 1 };
    };

    Model.updateMany = async (filter, update) => {
      const list = store.get(modelName) || [];
      let count = 0;
      for (const d of list) {
        if (matchesFilter(d, filter)) {
          applyUpdate(d, update);
          count++;
        }
      }
      return { modifiedCount: count };
    };

    Model.findOneAndUpdate = async (filter, update, options = {}) => {
      const list = store.get(modelName) || [];
      let found = list.find((d) => matchesFilter(d, filter));
      if (!found && options.upsert) {
        const base = new Model({ ...filter, ...(update.$setOnInsert || {}) }).toObject();
        base._id = new mongoose.Types.ObjectId();
        base.createdAt = new Date();
        base.updatedAt = new Date();
        applyUpdate(base, update);
        checkUniques(modelName, base);
        list.push(base);
        return wrapDoc(modelName, Model, base);
      }
      if (!found) return null;
      applyUpdate(found, update);
      return wrapDoc(modelName, Model, found);
    };

    Model.findByIdAndUpdate = async (id, update, options = {}) => {
      return Model.findOneAndUpdate({ _id: id }, update, options);
    };

    Model.deleteOne = async (filter) => {
      const list = store.get(modelName) || [];
      const idx = list.findIndex((d) => matchesFilter(d, filter));
      if (idx >= 0) {
        list.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    };

    Model.deleteMany = async (filter = {}) => {
      const list = store.get(modelName) || [];
      const kept = list.filter((d) => !matchesFilter(d, filter));
      const deletedCount = list.length - kept.length;
      store.set(modelName, kept);
      return { deletedCount };
    };
  }

  function applyUpdate(doc, update) {
    if (update.$set) {
      for (const [k, v] of Object.entries(update.$set)) {
        setNested(doc, k, v);
      }
    }
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        const curr = Number(getNested(doc, k) || 0);
        setNested(doc, k, curr + Number(v));
      }
    }
    doc.updatedAt = new Date();
  }

  return { store, resetAll };
}
