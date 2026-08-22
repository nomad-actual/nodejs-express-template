import PinoHttp from 'pino-http'
import { randomUUID } from 'node:crypto'
import logger from './logger.ts'

const httpLogger = PinoHttp.pinoHttp({
    logger: logger,
    genReqId: (req: any, res: any) => {
        const existingID = req.id ?? req.headers['x-request-id']
        
        if (existingID) return existingID

        const id = randomUUID()
        res.setHeader('x-request-id', id)

        return id
    },
    customLogLevel: (_req: any, res: any, err: any) => {
        if (err || res.statusCode >= 500) return 'error'
        if (res.statusCode >= 400) return 'warn'
        return 'info'
    },
})

export default httpLogger
