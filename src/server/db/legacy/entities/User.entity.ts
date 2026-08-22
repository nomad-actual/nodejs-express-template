import { EntitySchema } from "typeorm"

// EntitySchema (not decorators) so the service runs under Node type stripping
// (amaro's transform mode does not support legacy decorators)
export class User {
    id!: string
    firstName!: string
    lastName!: string
    isActive!: boolean
}

export const UserEntitySchema = new EntitySchema<User>({
    name: 'User',
    target: User,
    tableName: 'users',
    columns: {
        id: {
            type: 'varchar',
            length: '36',
            primary: true,
            generated: 'uuid',
        },
        firstName: {
            type: 'varchar',
        },
        lastName: {
            type: 'varchar',
        },
        isActive: {
            type: 'boolean',
        },
    },
})
