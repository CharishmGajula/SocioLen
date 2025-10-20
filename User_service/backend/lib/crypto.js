import argon2 from "argon2";

const ARGON_OPTS = {
  type: argon2.argon2id,
  timeCost: Number(process.env.ARGON_TIME_COST) || 3,
  memoryCost: Number(process.env.ARGON_MEMORY_COST) || 65536, 
  parallelism: Number(process.env.ARGON_PARALLELISM) || 1,
};

export async function hashPassword(plain) {
  return argon2.hash(plain, ARGON_OPTS);
}

export async function verifyPassword(plain, hash) {
  try {
    return await argon2.verify(hash, plain); 
  } catch {
    return false;
  }
}
