package in.caffinogrand.api.users.repository;

import in.caffinogrand.api.users.domain.Role;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RoleRepository extends JpaRepository<Role, UUID> {

    Optional<Role> findByCode(String code);

    @Query("select p.code from RolePermission rp join rp.permission p where rp.role.code = :roleCode order by p.code")
    List<String> findPermissionCodes(@Param("roleCode") String roleCode);

    @Query("""
            select distinct p.code from UserRole ur
              join ur.role r join r.permissions rp join rp.permission p
             where ur.user.id = :userId
             order by p.code""")
    List<String> findPermissionCodesForUser(@Param("userId") UUID userId);
}
