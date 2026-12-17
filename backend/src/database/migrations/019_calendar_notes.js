// One short note per team per day, shown on the finance calendar (e.g. "Nghỉ lễ").
exports.up = (knex) => knex.schema.createTable('calendar_notes', (table) => {
    table.bigIncrements('id').primary();
    table.bigInteger('team_id').notNullable().references('id').inTable('teams').onDelete('CASCADE');
    table.date('note_date').notNullable();
    table.string('content', 200).notNullable();
    table.bigInteger('created_by').nullable().references('id').inTable('users');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['team_id', 'note_date']);
});

exports.down = (knex) => knex.schema.dropTable('calendar_notes');
