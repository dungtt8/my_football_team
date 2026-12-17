// One MOTM (man of the match) vote per voter per match session; changeable until the deadline.
exports.up = (knex) => knex.schema.createTable('motm_votes', (table) => {
    table.bigIncrements('id').primary();
    table.bigInteger('session_id').notNullable().references('id').inTable('attendance_sessions').onDelete('CASCADE');
    table.bigInteger('team_id').notNullable().references('id').inTable('teams').onDelete('CASCADE');
    table.bigInteger('voter_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.bigInteger('candidate_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.unique(['session_id', 'voter_id']);
    table.index(['session_id', 'candidate_id']);
});

exports.down = (knex) => knex.schema.dropTable('motm_votes');
