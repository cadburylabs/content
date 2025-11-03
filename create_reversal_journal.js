/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/record', 'N/search', 'N/log', 'N/config', 'N/runtime'], 
    (record, search, log, config, runtime) => {
    
        const SAVED_SEARCH_ID = 'customsearch4521'; // Replace with your saved search
    
        function execute(scriptContext) {
            try {
                const script = runtime.getCurrentScript();
                const reconAccount = script.getParameter({ name: 'custscript4' });
    
                if (!reconAccount) {
                    log.error('Missing Script Parameter', 'custscript_recon_account not configured');
                    return;
                }
    
                // -----------------------
                // Company Base Currency
                // -----------------------
                const companyConfig = config.load({ type: config.Type.COMPANY_INFORMATION });
                const baseCurrencyId = companyConfig.getValue('basecurrency');
                const baseCurrencyText = companyConfig.getText('basecurrency');
    
                // -----------------------
                // Dates
                // -----------------------
                const today = new Date();
                const tomorrow = new Date(today);
                tomorrow.setDate(today.getDate() + 1);
    
                // -----------------------
                // Load search
                // -----------------------
                const accountSearch = search.load({ id: SAVED_SEARCH_ID });
    
                let processed = 0;
    
                accountSearch.run().each(result => {
                    const account = result.getValue({ name: 'account', summary: search.Summary.GROUP });
                    const accountText = result.getText({ name: 'account', summary: search.Summary.GROUP });
    
                    const baseAmount = parseFloat(result.getValue({ name: 'amount', summary: search.Summary.SUM }) || 0);
                    const foreignAmount = parseFloat(result.getValue({ name: 'fxamount', summary: search.Summary.SUM }) || 0);
    
                    const currencyId = result.getValue({ name: 'currency', summary: search.Summary.GROUP });
                    const currencyText = result.getText({ name: 'currency', summary: search.Summary.GROUP });
    
                    if (!account || (!baseAmount && !foreignAmount)) return true; // skip empty
    
                    let postingAmount = baseAmount;
                    let exchangeRate = 1.0;

    
                    if (currencyId && currencyId !== baseCurrencyId) {
                        if (foreignAmount && baseAmount) {
                            postingAmount = foreignAmount;
                            exchangeRate = baseAmount / foreignAmount;
                        }
                    }
    
                    try {
                        // -----------------------
                        // Create Reversal Journal
                        // -----------------------
                        const reversalJournal = record.create({
                            type: record.Type.JOURNAL_ENTRY,
                            isDynamic: false
                        })
                        .setValue({
                            fieldId: 'memo',
                            value: `Reversal of account ${accountText} (${currencyText})`
                        })
                        .setValue({
                            fieldId: 'subsidiary',
                            value: 1 // fixed subsidiary
                        })
                        .setText({
                            fieldId: 'currency',
                            text: currencyText || baseCurrencyText
                        })
                        .setValue({
                            fieldId: 'trandate',
                            value: today
                        })
                        .setValue({
                            fieldId: 'reversaldate',
                            value: tomorrow
                        });
    
                        if (currencyId && currencyId !== baseCurrencyId && exchangeRate) {
                            reversalJournal.setValue({
                                fieldId: 'exchangerate',
                                value: exchangeRate
                            });
                        }
    
                        // Line 0: Recon account
                        reversalJournal.setSublistValue({
                            sublistId: 'line',
                            fieldId: 'account',
                            line: 0,
                            value: reconAccount
                        });
                        reversalJournal.setSublistValue({
                            sublistId: 'line',
                            fieldId: postingAmount > 0 ? 'credit' : 'debit',
                            line: 0,
                            value: Math.abs(postingAmount)
                        });
    
                        // Line 1: Transaction account
                        reversalJournal.setSublistValue({
                            sublistId: 'line',
                            fieldId: 'account',
                            line: 1,
                            value: account
                        });
                        reversalJournal.setSublistValue({
                            sublistId: 'line',
                            fieldId: postingAmount > 0 ? 'debit' : 'credit',
                            line: 1,
                            value: Math.abs(postingAmount)
                        });
    
                        const reversalJournalId = reversalJournal.save();
                        log.audit('Reversal Journal Created', {
                            account: accountText,
                            currency: currencyText,
                            baseAmount,
                            foreignAmount,
                            postingAmount,
                            exchangeRate,
                            reversalJournalId
                        });
    
                        processed++;
    
                    } catch (err) {
                        log.error('Error creating journal', {
                            account: accountText,
                            message: err.message
                        });
                    }
    
                    // Governance check
                    if (runtime.getCurrentScript().getRemainingUsage() < 200) {
                        log.audit('Governance Low', `Processed: ${processed}`);
                        return false; // stop iteration
                    }
    
                    return true;
                });
    
                log.audit('Scheduled Script Completed', { processed });
    
            } catch (e) {
                log.error('Fatal Error in Scheduled Script', e.message);
            }
        }
    
        return { execute };
    });
    