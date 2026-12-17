import * as UserRepository from '../repository/user.repository';
import * as CountryRepository from '../../system/repository/country.repository';
import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/CustomErrors';

// Usuario con su país y su rol.
export const getById = async (id: number) => {
    const user = await UserRepository.findById(id);
    if (!user) throw new NotFoundError('Usuario no encontrado');
    return user;
};

// País existente y habilitado.
export const assertCountryAvailable = async (countryId: number) => {
    const country = await CountryRepository.findById(countryId);
    if (!country) throw new BadRequestError('El país seleccionado no existe.');
    if (!country.is_active) throw new BadRequestError('El país seleccionado no está disponible actualmente.');
};

// Correo libre entre los usuarios no eliminados.
export const assertEmailAvailable = async (email: string, exceptUserId?: number) => {
    const existing = await UserRepository.findByEmail(email);
    if (existing && existing.user_id !== exceptUserId) {
        throw new ConflictError('Ya existe un usuario registrado con este correo electrónico.');
    }
};
