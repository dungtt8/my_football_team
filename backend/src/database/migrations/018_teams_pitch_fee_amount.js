// Default pitch rental fee per match; when set (> 0), each new match session
// auto-creates a pending "pitch rental" expense.
exports.up = (knex) => knex.schema.alterTable('teams', (table) => {
    table.decimal('pitch_fee_amount', 12, 2).nullable();
});

exports.down = (knex) => knex.schema.alterTable('teams', (table) => {
    table.dropColumn('pitch_fee_amount');
});
