import { startAppServer, stopAppServer } from './server/app.server.ts'
import { startHealthServer, stopHealthServer } from './server/health.server.ts'
import { loadConfig } from './utils/config.ts'
import logger from './utils/logger.ts'
import { startDbs, stopDbs, testWrite } from './server/db/database.ts'
import { sleep } from './utils/system.utils.ts'

// needs import somewhere global
import 'reflect-metadata'

const config = loadConfig()

async function start() {
    logger.info('Service starting up!')

    // fail fast on missing auth secrets
    if (!config.jwtSecret || !config.jwtRefreshSecret) {
        logger.error('Refusing to start: JWT_SECRET and JWT_REFRESH_SECRET must be non-empty')
        process.exit(1)
    }

    // init toggles

    try {
        await startDbs()
    } catch (e) {
        logger.error({ err: e }, 'Failed to start databases')
        process.exit(1)
    }

    // init vendor stuff (like aws, etc)

    try {
        await startHealthServer(config.healthServer)
        await startAppServer(config.appServer)
    } catch (e) {
        logger.error({ err: e }, 'Failed to start HTTP servers')
        process.exit(1)
    }

    // non-fatal check: report but keep serving
    try {
        const count = await testWrite()
        logger.info(`Test write to db successful: ${count}`)
    } catch (e) {
        logger.warn({ err: e }, 'DB test write failed (non-fatal)')
    }

    // todo swagger/open api server whe not running in prod
}

async function shutdown() {
    logger.warn('Shutdown signal recieved! Waiting for grace period...')

    await sleep(config.system.shutdownGracePeriod)

    logger.warn('Shutdown commencing')

    // safely shutdown regardless of outcome
    const promises = await Promise.allSettled([
        stopAppServer(),
        stopHealthServer(),
        stopDbs(),
    ])

    promises.forEach((p => {
        if (p.status === 'rejected') {
            logger.error({ err: p.reason }, 'Shutdown promise rejection')
        }
    }))

    process.exit(0)
}

process.on('SIGINT', () => shutdown())
process.on('SIGTERM', () => shutdown())
process.on('uncaughtException', (error: Error) => logger.error({ err: error }, 'Uncaught error'))

start().catch((e) => {
    logger.error({ err: e }, 'Error initializing Service')
    process.exit(1)
})
