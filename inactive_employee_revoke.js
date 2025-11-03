/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/search', 'N/format', 'N/record'], (search, format, record) => {

    function execute() {
        try {
            const mySearch = search.load({ id: 'customsearch_inactive_employee_search' });

            mySearch.run().each(result => {
                const lastLoginDateStr = result.getValue({
                    name: 'date',
                    join:"loginAuditTrail",
                    summary: search.Summary.MAX
                });
                const empId = result.getValue({
                    name: 'internalid',
                    summary: search.Summary.GROUP
                });
                const empName = result.getValue({
                    name: 'entityid',
                    summary: search.Summary.GROUP
                });

                // Parse login date
                let lastLoginDate = null;
                if (lastLoginDateStr) {
                    lastLoginDate = format.parse({
                        value: lastLoginDateStr,
                        type: format.Type.DATETIME
                    });
                }

                const now = new Date();
                const threeMonthsAgo = new Date();
                threeMonthsAgo.setMonth(now.getMonth() - 3);


                // Compare and update
                if (lastLoginDate &&
                    lastLoginDate < threeMonthsAgo) {

                    record.submitFields({
                        type: "employee",
                        id: empId,
                        values: { "giveaccess": false },
                        options: {
                            enableSourcing: false,
                            ignoreMandatoryFields : true
                        }
                    });
                    log.audit('Access revoked', { employeeId: empId, employeeName: empName });
                }

                return true;
            });

        } catch (e) {
            log.error('Error in Inactive Employees Revoke Access Script', e);
        }
    }

    return { execute };
});
