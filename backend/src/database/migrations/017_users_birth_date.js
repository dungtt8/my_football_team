// Add birth_date column to users (player profile date of birth).
exports.up = (knex) => knex.schema.alterTable('users', (table) => {
    table.date('birth_date').nullable();
});

exports.down = (knex) => knex.schema.alterTable('users', (table) => {
    table.dropColumn('birth_date');
});
