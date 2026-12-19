import { useSearchParams } from './useSearchParams';
import { useCallback } from 'react';
import { useUrlWriter } from './urlState';

/**
 * Universal hook URL query params bilan ishlash uchun. Yozish — `useUrlWriter` (`urlState.ts`): `replace`, bitta
 * hodisadagi bir nechta yozuv bir-birini o'chirmaydi, `location.state` saqlanadi.
 *
 * @example
 * const { getParam, setParam, removeParam, getAllParams } = useQueryParams();
 * 
 * // Param olish
 * const search = getParam('search');
 * 
 * // Param qo'shish/yangilash
 * setParam('search', 'test');
 * 
 * // Param o'chirish
 * removeParam('search');
 * 
 * // Barcha params olish
 * const allParams = getAllParams();
 */
export const useQueryParams = () => {
    const [searchParams] = useSearchParams();
    const writeUrl = useUrlWriter();

    /**
     * Bitta param qiymatini olish
     */
    const getParam = useCallback(
        (key: string): string | null => {
            return searchParams.get(key);
        },
        [searchParams]
    );

    /**
     * Bitta param qo'shish yoki yangilash
     */
    const setParam = useCallback(
        (key: string, value: string) => {
            writeUrl((params) => {
                if (value) {
                    params.set(key, value);
                } else {
                    params.delete(key);
                }
            });
        },
        [writeUrl]
    );

    /**
     * Bir nechta paramlarni bir vaqtda qo'shish/yangilash
     */
    const setMultipleParams = useCallback(
        (params: Record<string, string>) => {
            writeUrl((current) => {
                Object.entries(params).forEach(([key, value]) => {
                    if (value) {
                        current.set(key, value);
                    } else {
                        current.delete(key);
                    }
                });
            });
        },
        [writeUrl]
    );

    /**
     * Bitta param o'chirish
     */
    const removeParam = useCallback(
        (key: string) => {
            writeUrl((params) => params.delete(key));
        },
        [writeUrl]
    );

    /**
     * Barcha paramlarni o'chirish
     */
    const clearAllParams = useCallback(() => {
        writeUrl((params) => [...params.keys()].forEach((key) => params.delete(key)));
    }, [writeUrl]);

    /**
     * Barcha paramlarni object sifatida olish
     */
    const getAllParams = useCallback((): Record<string, string> => {
        const params: Record<string, string> = {};
        searchParams.forEach((value, key) => {
            params[key] = value;
        });
        return params;
    }, [searchParams]);

    /**
     * Param mavjudligini tekshirish
     */
    const hasParam = useCallback(
        (key: string): boolean => {
            return searchParams.has(key);
        },
        [searchParams]
    );

    return {
        getParam,
        setParam,
        setMultipleParams,
        removeParam,
        clearAllParams,
        getAllParams,
        hasParam,
    };
};
