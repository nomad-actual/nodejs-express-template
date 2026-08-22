import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import logger from '../../utils/logger.ts'
import { loadConfig, isLocal } from '../../utils/config.ts'
import { User, UserEntitySchema } from './legacy/entities/User.entity.ts'
import { getLegacyDb } from './legacy/legacy.db.ts'


export async function startDbs() {
    if (isLocal()) {
        // better-sqlite3 creates the file but not parent directories
        const { database } = loadConfig().databases.legacy
        mkdirSync(dirname(resolve(database)), { recursive: true })
    }

    return getLegacyDb().initialize()
}

export async function stopDbs() {
    if (!getLegacyDb().isInitialized) {
        logger.info('Legacy database not init-ed')
        return
    }

    return getLegacyDb().destroy()
}

export async function testWrite() {
    const db = getLegacyDb()

    // run inside a transaction and roll back so we don't grow the table on every boot
    const qr = db.createQueryRunner()
    await qr.connect()
    try {
        await qr.startTransaction()

        const user = new User()
        user.firstName = 'John'
        user.lastName = 'Doe'
        user.isActive = true
        await qr.manager.save(user)

        const count = await qr.manager.count(UserEntitySchema)
        await qr.rollbackTransaction()

        return count
    } catch (e) {
        await qr.rollbackTransaction().catch(() => {})
        throw e
    } finally {
        await qr.release()
    }
}
